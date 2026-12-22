import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTodayLists,toMillis} from '../src/product/today-lists.js';
import {Timestamp,type Quote} from '../src/types.js';

const DAY=24*60*60*1000;
const now=Date.UTC(2026,11,15,12);
const ts=(daysAgo:number)=>Timestamp.fromMillis(now-daysAgo*DAY);
const quote=(id:string,patch:Partial<Quote>):Quote=>({id,userId:'u',quoteNumber:id,clientName:`Cliente ${id}`,clientPhone:'',clientVehicleOrService:'',items:[],subtotal:0,discountTotal:0,total:250,validValueDays:10,status:'sent',createdAt:ts(1),updatedAt:ts(1),...patch});

test('toMillis accepts Timestamp, ISO text and rejects junk',()=>{
  assert.equal(toMillis(Timestamp.fromMillis(1000)),1000);
  assert.equal(toMillis('2026-12-15T12:00:00Z'),now);
  assert.equal(toMillis('not a date'),null);
  assert.equal(toMillis(null),null);
});
test('approved in the last 30 days goes to collect, older does not',()=>{
  const lists=buildTodayLists([quote('a',{status:'approved',approvedAt:ts(3)}),quote('b',{status:'approved',approvedAt:ts(40)})],now);
  assert.deepEqual(lists.toCollect.map(item=>item.quote.id),['a']);
  assert.equal(lists.toCollect[0].days,3);
});
test('sent or viewed for 2+ days without answer goes to follow-up, oldest first',()=>{
  const lists=buildTodayLists([
    quote('new',{status:'sent',sentAt:ts(1)}),
    quote('old',{status:'viewed',sentAt:ts(9)}),
    quote('mid',{status:'pending',sentAt:ts(3)}),
    quote('draft',{status:'draft',createdAt:ts(20)}),
    quote('no',{status:'rejected',sentAt:ts(20)}),
    quote('live-ok',{status:'sent',sentAt:ts(5),liveQuote:{status:'accepted',version:1,createdAt:null,validUntil:null,viewedAt:null,acceptedAt:ts(1).toDate().toISOString(),rejectedAt:null}}),
  ],now);
  assert.deepEqual(lists.toFollowUp.map(item=>item.quote.id),['old','mid']);
});
test('remind clients served 6+ months ago only when nothing newer exists for them',()=>{
  const lists=buildTodayLists([
    quote('ana-old',{clientName:'Ana',status:'approved',approvedAt:ts(200),createdAt:ts(205)}),
    quote('bia-old',{clientName:'Bia',status:'approved',approvedAt:ts(220),createdAt:ts(225)}),
    quote('bia-new',{clientName:'Bia',status:'sent',sentAt:ts(10),createdAt:ts(10)}),
    quote('caio',{clientName:'Caio',status:'approved',approvedAt:ts(90),createdAt:ts(95)}),
  ],now);
  assert.deepEqual(lists.toRemind.map(item=>item.quote.id),['ana-old']);
});
test('building the lists never changes the quotes',()=>{
  const quotes=[quote('a',{status:'approved',approvedAt:ts(3)})];
  const before=JSON.stringify(quotes);
  buildTodayLists(quotes,now);
  assert.equal(JSON.stringify(quotes),before);
});
