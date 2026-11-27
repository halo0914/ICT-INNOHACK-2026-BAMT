import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';
import { testAddress } from './support/address.mjs';

async function fixture(t, timestamp = '2026-11-27T06:00:00Z') {
  const DB = openDatabase();
  t.after(() => DB.close());
  const env = { DB, BAMT_TEST_NOW:timestamp };
  let token;
  const request = async (route, method = 'GET', body) => {
    const response = await worker.fetch(new Request('http://bamt.test/api/' + route, { method,
      headers:{ ...(token && {authorization:'Bearer ' + token}), ...(body && {'content-type':'application/json'}) },
      ...(body && { body:JSON.stringify(body) }),
    }), env);
    return { status:response.status, data:await response.json() };
  };
  token = (await request('sessions', 'POST')).data.token;
  return { env, request };
}

test('V11 checkout requires a selected receipt day and books exactly the selected minute without a work schedule', async t => {
  const { request } = await fixture(t);
  assert.equal((await request('account')).data.pattern.configured, false);
  const pending = await request('account', 'PATCH', { profile:{ deliveryAddress:testAddress,
    commuteMinutes:180, sleepAt:'03:00', receiptSchedule:{mode:'direct', dates:[], post:'17:37'} } });
  assert.equal(pending.status, 200);
  assert.ok(!Object.hasOwn(pending.data.profile,'sleepAt'));
  assert.equal((await request('quote?planId=post')).data.blocked.code, 'no_receipt_dates');
  assert.equal((await request('subscription','POST',{planId:'post'})).status,422);
  const receiptSchedule = {mode:'direct', dates:['2026-11-28'], post:'17:37'};
  await request('account','PATCH',{ profile:{receiptSchedule} });
  const quote = (await request('quote?planId=post')).data;
  assert.equal(quote.blocked,null);
  assert.equal(quote.planned,1);
  assert.equal(quote.pricing.amount,89000);
  const start = await request('subscription','POST',{planId:'post'});
  assert.equal(start.status,201);
  assert.equal(start.data.orders.length,1);
  const [original] = start.data.orders;
  assert.deepEqual([original.receiveAt, original.receiveDate, original.workDate],['2026-11-28T08:37:00.000Z','2026-11-28',null]);
  const changed = await request('account','PATCH',{ pattern:{cycle:[{kind:'off'}]} });
  assert.deepEqual(changed.data.orders,[original]);
});

test('V11 rejected exact pickup request exposes a real alternative without authorizing payment', async t => {
  const { request } = await fixture(t);
  await request('account','PATCH',{ profile:{ mode:'pickup', pickupId:'myeongji',
    receiptSchedule:{mode:'direct', dates:['2026-11-28'], post:'17:37'} } });
  const { data } = await request('quote?planId=post');
  assert.equal(data.pricing,null);
  assert.deepEqual(data.blocked, { code:'pickup_hours', message:'희망 수령시간이 픽업 후보지 운영시간에 포함되지 않아요.',
    phase:'post', requestedAt:'2026-11-28T08:37:00.000Z', alternativeAt:'2026-11-28T00:29:00.000Z' });
  assert.equal((await request('subscription','POST',{planId:'post'})).status,422);
  assert.deepEqual((await request('account')).data.orders,[]);
});

test('V11 linked actual receipt day and work day views share the same locked order through year rollover', async t => {
  const { env, request } = await fixture(t, '2026-12-30T01:00:00Z');
  await request('account','PATCH',{ profile:{ deliveryAddress:testAddress,
    receiptSchedule:{ mode:'linked', preOffsetMinutes:40, postOffsetMinutes:35 } },
    pattern:{startDate:'2026-12-31',cycle:[{kind:'evening',start:'22:00',end:'06:00'},{kind:'off'}]} });
  const result = await request('subscription','POST',{planId:'both'});
  assert.equal(result.status,201);
  assert.equal(result.data.subscription.amount,159000);
  const firstOut = result.data.orders.find(order => order.id==='2026-12-31-post');
  assert.equal(firstOut.receiveAt,'2026-12-31T21:35:00.000Z');
  env.BAMT_TEST_NOW=firstOut.cutoffAt;
  const december = (await request('calendar?month=2026-12')).data.rows.find(row=>row.workDate==='2026-12-31');
  const january = (await request('calendar?month=2027-01')).data.receiptRows[0];
  const byWork = december.deliveries.find(order=>order.id===firstOut.id);
  const byReceipt = january.deliveries.find(order=>order.id===firstOut.id);
  assert.deepEqual(byWork,byReceipt);
  assert.deepEqual([byReceipt.workDate,byReceipt.receiveDate,byReceipt.status],['2026-12-31','2027-01-01','locked']);
  const changed = await request('account','PATCH',{pattern:{overrides:{
    '2026-12-31':{kind:'night',start:'22:00',end:'08:00'},
  }}});
  const preserved = changed.data.orders.find(order=>order.id===firstOut.id);
  assert.equal(preserved.receiveAt,firstOut.receiveAt);
  assert.equal(preserved.scheduleConflict.expectedAt,'2026-12-31T23:35:00.000Z');
});

test('V11 configured pickup qualifies an integrated quote only with two actual selectable clocks', async t => {
  const { request } = await fixture(t);
  const dates = ['2026-11-28'];
  const profile = { mode:'pickup', pickupId:'myeongji', receiptSchedule:{mode:'direct',dates,pre:'06:30',post:'09:00'} };
  await request('account','PATCH',{profile});
  const quote = (await request('quote?planId=both')).data;
  assert.equal(quote.blocked,null);
  assert.equal(quote.planned,2);
  assert.equal(quote.pricing.amount,157500);
  const start = await request('subscription','POST',{planId:'both'});
  assert.equal(start.status,201);
  assert.deepEqual(start.data.orders.map(slot=>slot.receiveAt),['2026-11-27T21:30:00.000Z','2026-11-28T00:00:00.000Z']);
});

test('linked receipt saves an exact clock on the overnight shift end date', async t => {
  const { request } = await fixture(t, '2026-12-30T01:00:00Z');
  const receiptSchedule = { mode:'linked', linkedPostTime:'07:35', post:'17:37', postOffsetMinutes:15 };
  const result = await request('account','PATCH',{
    profile:{ deliveryAddress:testAddress, receiptSchedule },
    pattern:{startDate:'2026-12-31',cycle:[{kind:'night',start:'22:00',end:'06:00'},{kind:'off'}]},
  });
  assert.equal(result.status,200);
  const saved = (await request('account')).data.profile.receiptSchedule;
  assert.equal(saved.linkedPostTime,'07:35');
  assert.equal(saved.post,'17:37');
  const invalid = await request('account','PATCH',{profile:{receiptSchedule:{...receiptSchedule,linkedPostTime:'24:00'}}});
  assert.equal(invalid.status,400);

  const quote = (await request('quote?planId=post')).data;
  assert.equal(quote.blocked,null);
  const first = quote.schedule.flatMap(row=>row.deliveries)[0];
  assert.deepEqual([first.workDate,first.receiveDate,first.receiveAt],
    ['2026-12-31','2027-01-01','2026-12-31T22:35:00.000Z']);
  const booked = await request('subscription','POST',{planId:'post'});
  assert.equal(booked.status,201);
  assert.ok(booked.data.orders.some(order=>order.receiveAt===first.receiveAt));
});

test('linked receipt before shift end leaves the selected clock unavailable', async t => {
  const { request } = await fixture(t);
  await request('account','PATCH',{
    profile:{ deliveryAddress:testAddress, receiptSchedule:{mode:'linked',linkedPostTime:'06:59'} },
    pattern:{startDate:'2026-11-28',cycle:[{kind:'night',start:'19:00',end:'07:00'}]},
  });
  const quote = (await request('quote?planId=post')).data;
  assert.equal(quote.blocked?.code,'before_shift_end');
  assert.equal(quote.blocked.requestedAt,'2026-11-28T21:59:00.000Z');
  assert.equal(quote.planned,0);
  assert.equal((await request('subscription','POST',{planId:'post'})).status,422);
});

test('V11 two direct receipts at the same minute stay unbooked and the quote explains the conflict', async t => {
  const { request } = await fixture(t);
  await request('account','PATCH',{profile:{
    deliveryAddress:{base:testAddress.base},
    receiptSchedule:{mode:'direct', dates:['2026-11-28'], pre:'17:37', post:'17:37'},
  }});
  const quote = (await request('quote?planId=both')).data;
  assert.equal(quote.pricing,null);
  assert.equal(quote.blocked.code,'same_receipt_time');
  assert.equal((await request('subscription','POST',{planId:'both'})).status,422);
  assert.deepEqual((await request('account')).data.orders,[]);
});

test('V11 a guest with no saved schedule can view a personalized sample without any reserved receipt', async t => {
  const { request } = await fixture(t);
  const result = await request('meal-design','POST',{stateText:'다이어트 식단으로 만들어 주세요.'});
  assert.equal(result.status,200);
  assert.equal(result.data.mealPreview.goal,'diet');
  assert.ok(result.data.mealPreview.totals.kcal > 0);
  assert.deepEqual(result.data.orders,[]);
  assert.ok(result.data.weekly.every(day=>!day.deliveries.length));
  assert.equal(result.data.mealPlanSummary.applied,null);
});

test('V11 removing the last separate pre-shift date cannot silently book the post-shift dates', async t => {
  const { request } = await fixture(t);
  const receiptSchedule = {mode:'direct', dates:['2026-11-28'], preDates:[], pre:'17:37', post:'07:35'};
  await request('account','PATCH',{profile:{deliveryAddress:testAddress,receiptSchedule}});
  const quote = (await request('quote?planId=both')).data;
  assert.equal(quote.blocked.code,'no_receipt_dates');
  assert.equal(quote.blocked.phase,'pre');
  assert.equal(quote.pricing,null);
  assert.equal((await request('subscription','POST',{planId:'both'})).status,422);
  assert.deepEqual((await request('account')).data.orders,[]);
});

test('V11 receipt-date edits disclose cutoff conflicts before saving and keep the locked receipt', async t => {
  const { env, request } = await fixture(t);
  const original = {mode:'direct', dates:['2026-11-28'], post:'17:37'};
  await request('account','PATCH',{profile:{deliveryAddress:testAddress,receiptSchedule:original}});
  const subscribed = await request('subscription','POST',{planId:'post'});
  const first = subscribed.data.orders.find(row=>row.status === 'planned');
  env.BAMT_TEST_NOW = first.cutoffAt;
  const profile = {receiptSchedule:{...original,dates:['2026-11-29']}};
  const dry = await request('pattern-check','POST',{profile});
  assert.equal(dry.status,200);
  assert.equal(dry.data.conflicts[0].id,first.id);
  assert.deepEqual((await request('account')).data.profile.receiptSchedule.dates,original.dates);
  const saved = await request('account','PATCH',{profile});
  const preserved = saved.data.orders.find(row=>row.id === first.id);
  assert.equal(preserved.receiveAt,first.receiveAt);
  assert.equal(preserved.status,'locked');
  assert.ok(preserved.scheduleConflict);
});
