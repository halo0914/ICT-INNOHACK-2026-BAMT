import { ensureTestAddress, linkedPattern, linkedReceiptProfile } from './support/address.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';

const fixedNow = '2026-11-27T06:30:00Z';
const demoShift = { kind: 'night', start: '19:00', end: '07:00' };
const demoAddress = { label: '시연 배송지', base: '가상시 시연구 예시길 15', detail:'시연동', instructions: '안내소 테스트' };
const modelValue = { goal:'diet', highProtein:false, size:null, preferred:[], allergies:[], mild:false, noFried:false, excluded:[] };

function fixture(t, options = {}) {
  const DB = openDatabase();
  t.after(() => DB.close());
  const env = { DB, BAMT_TEST_NOW:fixedNow, ...options };
  async function call(path, { method = 'GET', body, raw, contentType = 'application/json', token, site } = {}) {
    if (path === 'subscription' && method === 'POST') await ensureTestAddress(async () => (await call('account', { token })).data.profile, profile => call('account', { method: 'PATCH', token, body: { profile } }));
    const response = await worker.fetch(new Request('https://bamt.test/api/' + path, {
      method,
      headers: { 'content-type':contentType, ...(token ? { authorization:'Bearer ' + token } : {}),
        ...(site ? { 'sec-fetch-site':site } : {}) },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    }), env);
    return { status:response.status, data:await response.json(), headers:response.headers };
  }
  const send = (path, method, token, body) => call(path, { method, token, body });
  const session = async () => (await send('sessions','POST')).data.token;
  return { env, call, send, session };
}

function provider(model = 'claude-sonnet-5-5', value = modelValue) {
  return Response.json({ model, stop_reason:'end_turn', content:[{ type:'text', text:JSON.stringify(value) }] });
}

test('QA-API-01 one limited meal stock is shared across both sides of midnight', async t => {
  const { env, send, session } = fixture(t,{BAMT_TEST_NOW:'2026-11-26T15:00:00Z'});
  const { data:catalog } = await send('catalog');
  env.BAMT_CATALOG_OVERRIDE = { ...catalog, meals:[{
    id:'demo-stock', name:'테스트 도시락', stock:1, price:10000, phases:['post'], areaIds:['busan-gangseo'],
    available:true, ingredients:['현미'], allergens:[], allergensKnown:true,
  }] };
  const token = await session();
  const setup = await send('account','PATCH',token,{
    profile:{...linkedReceiptProfile,receiptSchedule:{mode:'linked',postOffsetMinutes:210}},
    pattern:{ startDate:'2026-11-26', cycle:[demoShift] },
  });
  assert.equal(setup.status,200);
  const checkout = await send('subscription','POST',token,{ planId:'post' });
  assert.equal(checkout.status,201);
  const orders = checkout.data.orders.filter(order=>order.status==='planned');
  assert.equal(orders.length,1);
  assert.equal(orders[0].workDate,'2026-11-26');
  const reread=await send('account','GET',token);
  assert.deepEqual(reread.data.orders.filter(order=>order.status==='planned'), orders);

  env.BAMT_TEST_NOW=orders[0].cutoffAt;
  const locked=await send('account','GET',token);
  assert.equal(locked.data.orders.find(order=>order.id===orders[0].id).status,'locked');
  assert.equal(locked.data.orders.filter(order=>order.status==='planned').length,0);
});

test('QA-API-02 calendar retains the exact overnight time of a saved delivery', async t => {
  const { send, session } = fixture(t);
  const token = await session();
  await send('account','PATCH',token,{ profile:linkedReceiptProfile, pattern:{
    startDate:'2026-11-28', cycle:[{kind:'night',start:'02:10',end:'08:00'}],
  } });
  const checkout=await send('subscription','POST',token,{planId:'both'});
  assert.equal(checkout.status,201);
  const expected=checkout.data.orders.find(order=>order.phase==='pre'&&order.workDate==='2026-11-28');
  assert.equal(expected?.receiveAt,'2026-11-27T16:40:00.000Z');
  const calendar=await send('calendar?month=2026-11','GET',token);
  const row=calendar.data.rows.flatMap(r=>r.deliveries).find(d=>d.id===expected.id);
  assert.equal(row.receiveAt,expected.receiveAt);
});

test('QA-API-03 stale or malformed meal version is rejected before starting an external request', async t => {
  const { env, send, session }=fixture(t,{ANTHROPIC_API_KEY:'synthetic-test-key'});
  const token=await session();
  assert.equal((await send('meal-design','POST',token,{stateText:'다이어트'})).status,200);
  let requests=0;
  env.BAMT_CLAUDE_FETCH=async()=>{requests++;return provider();};
  const body={stateText:'다이어트 식단',modelConsent:true};
  const malformed=await send('meal-design','POST',token,{...body,expectedRevision:'1'});
  assert.equal(malformed.status,400);
  const stale=await send('meal-design','POST',token,{...body,expectedRevision:0});
  assert.equal(stale.status,409);
  assert.equal(stale.data.error.code,'newer_meal_design');
  assert.equal(requests,0);
});

test('QA-API-04 exact configured model is required before structured output may mutate data', async t => {
  const { send, session }=fixture(t,{
    ANTHROPIC_API_KEY:'synthetic-test-key',BAMT_CLAUDE_FETCH:async()=>provider('claude-opus-4-6'),
  });
  const token=await session();
  const result=await send('meal-design','POST',token,{stateText:'다이어트',modelConsent:true});
  assert.equal(result.status,503);
  assert.equal(result.data.error.code,'local_analysis_needed');
  const after=await send('account','GET',token);
  assert.equal(after.data.profile.mealDesign,undefined);
});

test('QA-API-05 overlapping SQLite writes preserve a single subscription and guest separation', async t => {
  const { call, send, session }=fixture(t);
  const [owner,guest]=await Promise.all([session(),session()]);
  const [address,pattern]=await Promise.all([
    send('account','PATCH',owner,{profile:{...linkedReceiptProfile,deliveryAddress:demoAddress}}),
    send('account','PATCH',owner,{pattern:{cycle:[demoShift,{kind:'off'}]}}),
  ]);
  assert.equal(address.status,200);
  assert.equal(pattern.status,200);
  const [a,b]=await Promise.all([
    send('subscription','POST',owner,{planId:'post'}),
    send('subscription','POST',owner,{planId:'post'}),
  ]);
  assert.deepEqual([a.status,b.status].sort(),[201,409]);
  const loaded=await send('account','GET',owner);
  assert.deepEqual(loaded.data.profile.deliveryAddress,demoAddress);
  assert.equal(loaded.data.pattern.cycle.length,2);
  assert.deepEqual(new Set(loaded.data.orders.map(order=>order.id)).size,loaded.data.orders.length);
  assert.equal(loaded.data.subscription.amount,89000);
  const stranger=await send('account','GET',guest);
  assert.equal(stranger.data.profile.deliveryAddress,null);
  assert.equal(stranger.data.subscription,null);
  assert.deepEqual(stranger.data.orders,[]);
  assert.equal(stranger.headers.get('cache-control'),'no-store');
  const rejected=await call('account',{method:'PATCH',token:owner,site:'cross-site',body:{
    profile:{receiptSchedule:{mode:'direct',dates:['2026-11-28'],post:'17:37'}},
  }});
  assert.equal(rejected.status,403);
  assert.equal((await send('account','GET',owner)).data.profile.receiptSchedule.mode,'linked');
});

test('QA-API-06 malformed JSON and body size cannot leave partial account changes', async t => {
  const { call, send, session }=fixture(t);
  const token=await session();
  const before=(await send('account','GET',token)).data.profile;
  for (const raw of ['null','[]','{', '{"profile":{"receiptSchedule":{"mode":"linked","postOffsetMinutes":9999}}}']) {
    const response=await call('account',{method:'PATCH',token,raw});
    assert.equal(response.status,400);
  }
  const wrongMime=await call('account',{method:'PATCH',token,contentType:'text/plain',raw:'{}'});
  assert.equal(wrongMime.status,400);
  const tooLarge=await call('account',{method:'PATCH',token,body:{padding:'가'.repeat(8500)}});
  assert.equal(tooLarge.status,413);
  assert.deepEqual((await send('account','GET',token)).data.profile,before);
});

const upstreamFailures = [
  ['401', async()=>new Response(null,{status:401})],
  ['429', async()=>new Response(null,{status:429})],
  ['502', async()=>new Response(null,{status:502})],
  ['network', async()=>{throw new TypeError('Synthetic network failure');}],
  ['deadline', async()=>{throw new DOMException('Synthetic timer','AbortError');}],
];
for (const [name, upstream] of upstreamFailures) {
  test('QA-API-07-'+name+' external provider failure is local-only and leaves the save path usable', async t=>{
    const { send, session }=fixture(t,{ANTHROPIC_API_KEY:'synthetic-test-key',BAMT_CLAUDE_FETCH:upstream});
    const token=await session();
    const failed=await send('meal-design','POST',token,{stateText:'다이어트',modelConsent:true});
    assert.equal(failed.status,503);
    assert.deepEqual(Object.keys(failed.data.error).sort(),['code','message']);
    assert.equal(failed.data.error.code,'local_analysis_needed');
    assert.equal((await send('account','GET',token)).data.profile.mealDesign,undefined);
    const local=await send('meal-design','POST',token,{stateText:'다이어트',allergens:['땅콩']});
    assert.equal(local.status,200);
    assert.equal(local.data.profile.mealDesign.goal,'diet');
    assert.equal(local.data.profile.mealDesign.provider,'local');
    assert.ok(local.data.weekly.flatMap(day=>day.deliveries).flatMap(order=>order.design?.parts??[])
      .every(part=>!(part.allergens??[]).includes('땅콩')));
  });
}

test('QA-API-08 checkout quote honors modular meal availability using identical checkout options', async t => {
  const { env, send, session }=fixture(t);
  const { data:catalog }=await send('catalog');
  env.BAMT_CATALOG_OVERRIDE={...catalog,foods:[]};
  const token=await session();
  await send('account','PATCH',token,{profile:linkedReceiptProfile,pattern:linkedPattern});
  const count = quote => quote.data.schedule.flatMap(row=>row.deliveries)
    .filter(delivery=>delivery.status==='planned').length;
  const legacy=await send('quote?planId=post','GET',token);
  assert.equal(legacy.status,200);
  assert.ok(count(legacy)>0);
  const modular=await send('quote?planId=post&useMealDesign=true','GET',token);
  assert.equal(modular.status,200);
  assert.equal(count(modular),0);
  const checkout=await send('subscription','POST',token,{planId:'post',useMealDesign:true});
  assert.equal(checkout.status,422);
  assert.equal(checkout.data.error.code,'no_deliveries');
  assert.equal((await send('account','GET',token)).data.subscription,null);
});

test('QA-API-09 quote and checkout retain a carryover receipt from the previous work date', async t => {
  const { env, send, session }=fixture(t,{BAMT_TEST_NOW:'2026-11-26T15:00:00Z'});
  const { data:catalog } = await send('catalog');
  env.BAMT_CATALOG_OVERRIDE = { ...catalog, meals:[{
    id:'demo-carryover', name:'시연 도시락', stock:1, price:10000, phases:['post'], areaIds:['busan-gangseo'],
    available:true, ingredients:['현미'], allergens:[], allergensKnown:true,
  }] };
  const token=await session();
  await send('account','PATCH',token,{profile:{...linkedReceiptProfile,receiptSchedule:{mode:'linked',postOffsetMinutes:210}},
    pattern:{startDate:'2026-11-26',cycle:[demoShift]}});
  const quote=await send('quote?planId=post','GET',token);
  assert.equal(quote.status,200);
  const checkout=await send('subscription','POST',token,{planId:'post'});
  assert.equal(checkout.status,201);
  const plannedIds=rows=>rows.filter(delivery=>delivery.status==='planned').map(delivery=>delivery.id);
  assert.equal(quote.data.schedule[0].carryover,true);
  assert.deepEqual(plannedIds(quote.data.schedule.flatMap(row=>row.deliveries)),plannedIds(checkout.data.orders));
  assert.equal(quote.data.schedule.filter(row=>!row.carryover).length,14);
});

test('QA-API-10 a transient storage write failure is contained to the request and clean retry succeeds', async t => {
  const { env, send, session }=fixture(t);
  const token=await session();
  const original=env.DB;
  const before=await send('account','GET',token);
  env.DB={ prepare(sql) {
    const statement=original.prepare(sql);
    if (!sql.startsWith('UPDATE accounts')) return statement;
    return { bind(...args) {
      return { ...statement.bind(...args), run:async()=>{ throw new Error('Synthetic failed atomic write'); } };
    }};
  }};
  const update={profile:{deliveryAddress:demoAddress},pattern:{cycle:[demoShift,{kind:'off'}]}};
  const failed=await send('account','PATCH',token,update);
  assert.equal(failed.status,503);
  assert.equal(failed.data.error.code,'service_unavailable');
  env.DB=original;
  const after=await send('account','GET',token);
  assert.deepEqual(after.data.profile,before.data.profile);
  assert.deepEqual(after.data.pattern,before.data.pattern);
  const retried=await send('account','PATCH',token,update);
  assert.equal(retried.status,200);
  assert.deepEqual(retried.data.profile.deliveryAddress,demoAddress);
  assert.equal(retried.data.pattern.cycle.length,2);
});

test('QA-API-11 a delayed analysis never overwrites a newer accepted meal version', async t => {
  const { env, send, session }=fixture(t,{ANTHROPIC_API_KEY:'synthetic-test-key'});
  const token=await session();
  const requested=Promise.withResolvers();
  const delayed=Promise.withResolvers();
  env.BAMT_CLAUDE_FETCH=async()=>{requested.resolve();return delayed.promise;};
  const earlier=send('meal-design','POST',token,{
    stateText:'다이어트',modelConsent:true,expectedRevision:0,
  });
  await requested.promise;
  let newer;
  try {
    newer=await send('meal-design','POST',token,{
      stateText:'벌크업 중이에요',expectedRevision:0,allergens:['땅콩']
    });
  } finally {
    delayed.resolve(provider());
  }
  const conflict=await earlier;
  assert.equal(newer.status,200);
  assert.equal(newer.data.profile.mealDesign.goal,'bulk');
  assert.equal(conflict.status,409);
  assert.equal(conflict.data.error.code,'newer_meal_design');
  const persisted=await send('account','GET',token);
  assert.deepEqual(persisted.data.profile.mealDesign,newer.data.profile.mealDesign);
  assert.deepEqual(persisted.data.profile.preferences.allergens,['땅콩']);
});

test('QA-API-12 the configured timeout actually aborts the pending external transport', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const { env, send, session }=fixture(t,{ANTHROPIC_API_KEY:'synthetic-test-key'});
  const token=await session();
  const arrived=Promise.withResolvers();
  env.BAMT_CLAUDE_FETCH=async(_url,{signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
    arrived.resolve(signal);
  });
  const pending=send('meal-design','POST',token,{stateText:'다이어트',modelConsent:true});
  const signal=await arrived.promise;
  t.mock.timers.tick(8499);
  assert.equal(signal.aborted,false);
  t.mock.timers.tick(1);
  const result=await pending;
  assert.equal(signal.aborted,true);
  assert.equal(result.status,503);
  assert.equal(result.data.error.code,'local_analysis_needed');
  assert.equal((await send('account','GET',token)).data.profile.mealDesign,undefined);
});
