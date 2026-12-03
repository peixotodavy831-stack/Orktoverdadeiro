import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {wiaTranscript,wiaMessageText,type WiaChatMessage} from '../src/product/adapters/wia-transcript.js';
import WiaConversation from '../src/product/screens/wia-conversation.js';

const turn={sessionId:'session-a',question:'Oi',sentAt:'2026-11-13T20:00:00Z',runId:'database-run-a',reply:'Olá!'};
test('acknowledged reply appears once across delayed history readback and subsequent messages',()=>{
  const pending=wiaTranscript([],turn.sessionId,turn);
  assert.deepEqual(pending.map(m=>m.role),['user','assistant']);
  const saved:WiaChatMessage[]=pending.map((m,i)=>({...m,id:'saved-'+i,runId:turn.runId}));
  assert.equal(wiaTranscript(saved,turn.sessionId,turn).length,2);
  assert.equal(wiaTranscript(saved.slice(0,1),turn.sessionId,turn).filter(m=>m.role==='user').length,1);
  const next=wiaTranscript(saved,turn.sessionId,{...turn,runId:undefined,reply:undefined,question:'E agora?'});
  assert.deepEqual(next.map(m=>m.content),['Oi','Olá!','E agora?']);
  assert.equal(next.filter(m=>m.role==='assistant').length,1,'never fabricates an assistant response while pending');
});
test('temporary turn never leaks into a different selected conversation',()=>{
  assert.deepEqual(wiaTranscript([],'session-b',turn),[]);
});
test('legacy draft presentation keeps the original persisted content intact',()=>{
  const original='Rascunho para revisão — nenhuma ação foi executada.\n\nOlá!';
  assert.deepEqual(wiaMessageText(original),{draft:true,text:'Olá!'});
  assert.equal(wiaMessageText('Uma resposta comum.').draft,false);
  assert.match(original,/Rascunho para revisão/);
});
test('conversation renders model HTML as text and distinguishes historical drafts',()=>{
  const html=renderToStaticMarkup(createElement(WiaConversation,{
    messages:[{id:'untrusted',role:'assistant',created_at:turn.sentAt,content:'**Resumo**\n\n<script>alert(1)</script>\n\n- Primeiro\n- Segundo'}],
    accessToken:null,pending:false,loading:false,error:null,truncated:false,onReload(){},onSuggestion(){},reviewRequired:false,onReview(){},
  }));
  assert.doesNotMatch(html,/<script>/);assert.match(html,/&lt;script&gt;/);assert.match(html,/<strong>Resumo<\/strong>/);assert.match(html,/<ul>/);
});
