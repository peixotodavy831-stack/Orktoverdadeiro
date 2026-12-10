import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const output='output/playwright/wia-chat';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
const checks=[];
const capture=async(page,options)=>{if(process.env.WIA_CHAT_INTERACTIONS_ONLY!=='1')await page.screenshot(options);};
const base='http://127.0.0.1:4187/tests/visual/index.html';
async function open(width,height,theme,scenario=''){
  const context=await browser.newContext({viewport:{width,height},colorScheme:theme});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`${base}?screen=wia&theme=${theme}&scenario=${scenario}`,{waitUntil:'networkidle',timeout:60000});
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('#wia-request')?.disabled);
  return {context,page,errors};
}
async function layout(page,label){
  const dimensions=await page.evaluate(()=>{
    const box=document.querySelector('.wia-chat-composer').getBoundingClientRect();
    return {width:innerWidth,documentWidth:document.documentElement.scrollWidth,composerBottom:box.bottom,height:innerHeight,
      transcriptScroll:document.querySelector('.wia-chat-scroll').clientHeight,
      unnamed:[...document.querySelectorAll('.wia-chat-shell button')].filter(b=>b.getBoundingClientRect().width&&!(b.getAttribute('aria-label')||b.textContent.trim()||b.title)).length};
  });
  assert.ok(dimensions.documentWidth<=dimensions.width+1,label+' horizontal overflow');
  assert.ok(dimensions.composerBottom<=dimensions.height+1,label+' composer outside viewport');
  assert.ok(dimensions.transcriptScroll>80,label+' conversation has no usable height');
  assert.equal(dimensions.unnamed,0,label+' unnamed buttons');
  return dimensions;
}
try{
  for(const [width,height] of [[1440,900],[390,844]])for(const theme of ['light','dark']){
    const {context,page,errors}=await open(width,height,theme);const label=`${width}-${theme}`;
    const dimensions=await layout(page,label);
    await capture(page,{path:`${output}/empty-${label}.png`,animations:'disabled'});
    for(const message of ['Como está a operação?','E qual o próximo passo?']){
      await page.getByLabel('Pergunta para a WIA',{exact:true}).fill(message);
      await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
      await page.waitForFunction(()=>!document.querySelector('#wia-request')?.disabled&&document.querySelectorAll('.wia-chat-message.is-assistant').length>0);
      await page.getByRole('button',{name:'Enviar mensagem',exact:true}).waitFor();
    }
    await page.waitForFunction(()=>document.querySelectorAll('.wia-chat-message.is-assistant').length===2);
    assert.equal(await page.locator('.wia-chat-message.is-user').count(),2,'user message duplicated');
    await page.reload({waitUntil:'networkidle'});
    await page.waitForFunction(()=>document.querySelectorAll('.wia-chat-message.is-assistant').length===2);
    assert.equal(await page.locator('.wia-chat-message.is-user').count(),2,'history changed after reload');
    await layout(page,label);
    await capture(page,{path:`${output}/conversation-${label}.png`,animations:'disabled'});
    await page.getByRole('button',{name:'Conversas anteriores',exact:true}).click();
    await page.getByRole('heading',{name:'Suas conversas'}).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Nova conversa',exact:true}).click();
    await page.getByRole('heading',{name:'O que vamos resolver?'}).waitFor();
    assert.equal(await page.locator('.wia-chat-message').count(),0);
    assert.deepEqual(errors,[]);checks.push({label,dimensions,messages:2,reload:'PASS',newConversation:'PASS',browserErrors:errors});
    await context.close();
  }
  {
    const {context,page,errors}=await open(390,844,'dark','chat-error');
    await page.getByLabel('Pergunta para a WIA',{exact:true}).fill('Meu pedido que falhou');
    await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
    await page.getByRole('alert').filter({hasText:'O Gemini demorou'}).waitFor();
    assert.equal(await page.getByLabel('Pergunta para a WIA',{exact:true}).inputValue(),'Meu pedido que falhou');
    assert.equal(await page.locator('.wia-chat-message.is-assistant').count(),0);
    await layout(page,'error');await capture(page,{path:`${output}/error-390-dark.png`});
    assert.deepEqual(errors,[]);checks.push({scenario:'error',draftPreserved:true,fakeReply:false});await context.close();
  }
  {
    const {context,page}=await open(1440,900,'light','chat-delayed');
    await page.getByLabel('Pergunta para a WIA',{exact:true}).fill('Primeira mensagem');
    await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
    await page.getByLabel('Pergunta para a WIA',{exact:true}).fill('Meu próximo pedido');
    await page.waitForFunction(()=>document.querySelectorAll('.wia-chat-message.is-assistant').length===1);
    assert.equal(await page.getByLabel('Pergunta para a WIA',{exact:true}).inputValue(),'Meu próximo pedido');
    checks.push({scenario:'pending',nextDraftPreserved:true});await context.close();
  }
  await writeFile(`${output}/result.json`,JSON.stringify({status:'PASS',evidence:'LOCAL_FIXTURES_NOT_HOSTED_E2E',checks},null,2));
  console.log(JSON.stringify({status:'PASS',cases:checks.length,output}));
}catch(error){await writeFile(`${output}/result.json`,JSON.stringify({status:'FAIL',error:String(error),checks},null,2));throw error;}
finally{await browser.close();}
