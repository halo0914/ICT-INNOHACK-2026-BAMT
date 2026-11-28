import { ensureTestAddress, linkedPattern, linkedReceiptProfile } from './support/address.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import {openDatabase} from '../server/local-db.mjs';

async function guestFixture(t) {
  const db=openDatabase();
  t.after(()=>db.close());
  const env={DB:db,BAMT_TEST_NOW:'2026-11-27T06:30:00.000Z'};
  let token;
  async function api(path,method='GET',body,expected=200){
    if (path === 'subscription' && method === 'POST') await ensureTestAddress(async () => (await api('account')).profile, profile => api('account', 'PATCH', { profile }));
    const r=await worker.fetch(new Request('http://bamt.test/api/'+path,{method,
      headers:{...(token&&{authorization:'Bearer '+token}),...(body&&{'content-type':'application/json'})},
      ...(body&&{body:JSON.stringify(body)})}),env);
    const result=await r.json();
    assert.equal(r.status,expected,path+': '+(result.error?.code??''));
    return result;
  }
  token=(await api('sessions','POST',null,201)).token;
  await api('account','PATCH',{profile:linkedReceiptProfile,pattern:linkedPattern});
  return {env,api,subscribe:()=>api('subscription','POST',{planId:'post'},201)};
}

test('QA-STATE-01 active, paused, resumed and cancelled subscription keep unique orders and protect locked receipts',async t=>{
  const {env,api,subscribe}=await guestFixture(t);
  const original=await subscribe();
  const first=original.orders[0];
  env.BAMT_TEST_NOW=first.cutoffAt;
  const paused=await api('subscription','PATCH',{status:'paused'});
  assert.equal(paused.subscription.status,'paused');
  const frozen=paused.orders.find(x=>x.id===first.id);
  assert.equal(frozen.status,'locked');
  assert.ok(paused.orders.filter(x=>x.id!==first.id).every(x=>x.status==='cancelled'));
  const resumed=await api('subscription','PATCH',{status:'active'});
  assert.equal(resumed.subscription.status,'active');
  assert.ok(resumed.orders.some(x=>x.status==='planned'));
  assert.deepEqual(resumed.orders.find(x=>x.id===first.id),frozen);
  const ended=await api('subscription','PATCH',{status:'cancelled'});
  assert.equal(ended.subscription.status,'cancelled');
  assert.ok(!ended.orders.some(x=>x.status==='planned'));
  const reread=await api('account');
  assert.deepEqual(reread.orders.find(x=>x.id===first.id),frozen);
  assert.equal(new Set(reread.orders.map(x=>x.id)).size,reread.orders.length);
  await api('subscription','PATCH',{status:'active'},409);
  const resubscribed=await subscribe();
  assert.deepEqual(resubscribed.orders.find(x=>x.id===first.id),frozen);
  assert.equal(new Set(resubscribed.orders.map(x=>x.id)).size,resubscribed.orders.length);
});

test('QA-STATE-02 receipt completion at exact KST boundary persists and duplicate completion has no effect',async t=>{
  const {env,api,subscribe}=await guestFixture(t);
  const order=(await subscribe()).orders[0];
  const path='orders/'+order.id;
  await api(path,'PATCH',{action:'complete'},409);
  env.BAMT_TEST_NOW=new Date(Date.parse(order.receiveAt)-1).toISOString();
  await api(path,'PATCH',{action:'complete'},409);
  env.BAMT_TEST_NOW=order.receiveAt;
  const exact=await api(path,'PATCH',{action:'complete'});
  const completed=exact.orders.find(x=>x.id===order.id);
  assert.equal(completed.status,'completed');
  assert.deepEqual(completed.receipt,order.receipt);
  assert.equal(completed.receiveAt,order.receiveAt);
  await api(path,'PATCH',{action:'complete'},409);
  assert.deepEqual((await api('account')).orders.find(x=>x.id===order.id),completed);
});

test('QA-STATE-03 changing one legacy menu retains the same order and hits cutoff lock',async t=>{
  const {env,api,subscribe}=await guestFixture(t);
  const started=await subscribe();
  const order=started.orders[0];
  const path='orders/'+order.id;
  assert.equal(order.design,undefined);
  const replacement=started.recommendations.find(x=>x.mealId!==order.mealId);
  assert.ok(replacement);
  const next=await api(path,'PATCH',{action:'change',mealId:replacement.mealId});
  const changed=next.orders.find(x=>x.id===order.id);
  assert.equal(changed.mealId,replacement.mealId);
  assert.equal(changed.receiveAt,order.receiveAt);
  assert.deepEqual(changed.receipt,order.receipt);
  assert.equal(next.orders.length,started.orders.length);
  env.BAMT_TEST_NOW=order.cutoffAt;
  await api(path,'PATCH',{action:'change',mealId:order.mealId},409);
  assert.equal((await api('account')).orders.find(x=>x.id===order.id).mealId,replacement.mealId);
});

test('QA-STATE-04 a pending external analysis cannot change a meal after its cutoff',async t=>{
  const {env,api,subscribe}=await guestFixture(t);
  await api('meal-design','POST',{stateText:'감량 중이에요',allergyStatus:'none',allergens:[]});
  const original=(await subscribe()).orders.find(x=>x.status==='planned'&&x.design);
  assert.ok(original,'a modifiable meal must exist');
  env.BAMT_TEST_NOW=new Date(Date.parse(original.cutoffAt)-1000).toISOString();
  env.ANTHROPIC_API_KEY='synthetic-fixture';
  let seen, release;
  const started=new Promise(resolve=>{seen=resolve;});
  env.BAMT_CLAUDE_FETCH=()=>{
    seen();
    return new Promise(resolve=>{release=resolve;});
  };
  const recovery=api('meal-design','POST',{stateText:'벌크업 중이에요',modelConsent:true});
  await started;
  env.BAMT_TEST_NOW=original.cutoffAt;
  release(Response.json({model:'claude-sonnet-5-5',stop_reason:'end_turn',
    content:[{type:'text',text:JSON.stringify({goal:'bulk',highProtein:true,size:null, preferred:[], allergies:[],
      mild:false,noFried:false,excluded:[]})}]}));
  const updated=await recovery;
  const frozen=updated.orders.find(x=>x.id===original.id);
  assert.equal(frozen?.status,'locked');
  assert.deepEqual(frozen.design,original.design);
  assert.equal(updated.profile.mealDesign.goal,'bulk');
  assert.deepEqual((await api('account')).orders.find(x=>x.id===original.id),frozen);
});
