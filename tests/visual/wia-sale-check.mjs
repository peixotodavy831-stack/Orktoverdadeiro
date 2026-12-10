import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const output='output/playwright/wia-sale';await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
const checks=[];
try{
 for(const [width,height,theme,scenario] of [[1440,900,'light','sale-new'],[390,844,'dark','sale-new'],[390,844,'light','sale-existing'],[1440,900,'dark','sale-error']]){
  const context=await browser.newContext({viewport:{width,height},colorScheme:theme});const page=await context.newPage();const errors=[];let writes=0;
  page.on('pageerror',e=>errors.push(e.message));
  // Observe fixture fetches without sending any production traffic.
  await page.addInitScript(()=>{window.__saleWrites=0;const original=window.fetch;Object.defineProperty(window,'fetch',{configurable:true,get(){return this.__fixtureFetch||original;},set(fn){this.__fixtureFetch=async(...args)=>{if(String(args[0]).includes('/confirm'))window.__saleWrites++;return fn(...args);};}});});
  await page.goto(`http://127.0.0.1:4187/tests/visual/index.html?screen=wia&theme=${theme}&scenario=${scenario}`,{waitUntil:'networkidle'});
  await page.getByLabel('Pergunta para a WIA',{exact:true}).fill('João Paulo vai comprar um ar-condicionado de 3400 reais de mim');
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await page.getByRole('button',{name:'Revisar e registrar negociação →'}).click();
  await page.getByRole('heading',{name:'Confirme o cliente'}).waitFor();
  assert.equal(await page.evaluate(()=>window.__saleWrites),0,'preview wrote data');
  if(scenario==='sale-existing')await page.getByRole('combobox',{name:/Cliente cadastrado/}).waitFor();
  else await page.getByRole('textbox',{name:'Telefone de João Paulo, com DDD'}).fill('(11) 99999-9999');
  const metrics=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,buttons:[...document.querySelectorAll('.wia-sale-review button')].map(el=>({height:el.getBoundingClientRect().height,text:el.textContent}))}));
  await page.screenshot({path:`${output}/${scenario}-${width}-${theme}-review.png`});
  assert.ok(metrics.scroll<=metrics.width+1);assert.ok(metrics.buttons.every(button=>button.height>=43.5),JSON.stringify(metrics));
  await page.getByRole('button',{name:scenario==='sale-existing'?'Confirmar e registrar negociação':'Confirmar cadastro e negociação',exact:true}).click();
  if(scenario==='sale-error'){
   await page.getByRole('alert').filter({hasText:'Nada foi salvo'}).waitFor();assert.equal(await page.getByText('Negociação registrada',{exact:true}).count(),0);
  }else{
   await page.getByText('Negociação registrada',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.__saleWrites),1);
   await page.reload({waitUntil:'networkidle'});await page.getByRole('button',{name:'Revisar e registrar negociação →'}).click();
   await page.getByText('Negociação registrada',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.__saleWrites),0,'reload resubmitted sale');
  }
  assert.deepEqual(errors,[]);checks.push({width,theme,scenario,status:'PASS',metrics});await context.close();
 }
 await writeFile(`${output}/result.json`,JSON.stringify({status:'PASS',evidence:'LOCAL_FIXTURES_NOT_HOSTED_E2E',checks},null,2));console.log(JSON.stringify({status:'PASS',cases:checks.length}));
}finally{await browser.close();}
