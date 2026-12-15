import test from 'node:test';
import assert from 'node:assert/strict';
import {metaInboundText} from '../supabase/functions/orkto-meta-webhook/event-boundary.ts';

test('text keeps the body unchanged',()=>{
 assert.equal(metaInboundText({type:'text',text:{body:'Oi, quero um orçamento'}}),'Oi, quero um orçamento');
});

test('template quick-reply buttons and interactive replies become readable choices',()=>{
 assert.equal(metaInboundText({type:'button',button:{text:'Quero agendar',payload:'AGENDAR'}}),'Resposta de botão: Quero agendar');
 assert.equal(metaInboundText({type:'button',button:{payload:'AGENDAR'}}),'Resposta de botão: AGENDAR');
 assert.equal(metaInboundText({type:'interactive',interactive:{type:'button_reply',button_reply:{id:'b1',title:'Sim'}}}),'Opção escolhida: Sim');
 assert.equal(metaInboundText({type:'interactive',interactive:{type:'list_reply',list_reply:{id:'l1',title:'Pintura',description:'2 cômodos'}}}),'Opção escolhida: Pintura (2 cômodos)');
 assert.equal(metaInboundText({type:'interactive',interactive:{type:'nfm_reply'}}),null);
});

test('location becomes a label and a maps link; invalid coordinates are rejected',()=>{
 assert.equal(metaInboundText({type:'location',location:{latitude:-15.79,longitude:-47.88,name:'Obra',address:'Asa Sul'}}),
  'Localização compartilhada: Obra · Asa Sul\nhttps://maps.google.com/?q=-15.79,-47.88');
 assert.equal(metaInboundText({type:'location',location:{latitude:-15.79,longitude:-47.88}}),'Localização compartilhada\nhttps://maps.google.com/?q=-15.79,-47.88');
 assert.equal(metaInboundText({type:'location',location:{latitude:'x',longitude:999}}),null);
});

test('shared contacts list name and phones; reactions and removals are described',()=>{
 assert.equal(metaInboundText({type:'contacts',contacts:[{name:{formatted_name:'Ana Souza'},phones:[{phone:'+55 61 99999-0000'}]}]}),
  'Contato compartilhado:\nAna Souza · +55 61 99999-0000');
 assert.equal(metaInboundText({type:'contacts',contacts:[{}]}),null);
 assert.equal(metaInboundText({type:'reaction',reaction:{message_id:'w',emoji:'❤️'}}),'Reagiu com ❤️ a uma mensagem.');
 assert.equal(metaInboundText({type:'reaction',reaction:{message_id:'w',emoji:''}}),'Removeu a reação de uma mensagem.');
});

test('media and unknown types stay on the unsupported path',()=>{
 for(const type of ['image','audio','video','document','sticker','order','system','unknown'])
  assert.equal(metaInboundText({type,[type]:{id:'m'}}),null);
});
