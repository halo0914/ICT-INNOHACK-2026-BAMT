import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';
import { linkedPattern, linkedReceiptProfile, testAddress } from './support/address.mjs';

// V10 H4·M5: a subscription needs a receivable setup. The quote shows the reason instead of an amount,
// and the API refuses the subscription even when the client skips its own checks.
function guest(t) {
  const DB = openDatabase();
  t.after(() => DB.close());
  const env = { DB, BAMT_TEST_NOW: '2026-11-27T06:30Z' };
  let token;
  const call = async (path, method = 'GET', body) => {
    const res = await worker.fetch(new Request('http://bamt.test/api/' + path, { method,
      headers: { ...(token && { authorization: 'Bearer ' + token }), ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }) }), env);
    return { status: res.status, data: await res.json() };
  };
  return { call, start: async () => { token = (await call('sessions', 'POST')).data.token; } };
}

async function refused(call, code) {
  const quote = await call('quote?planId=post');
  assert.equal(quote.status, 200);
  assert.equal(quote.data.pricing, null, 'no payment amount is shown');
  assert.equal(quote.data.blocked.code, code);
  const subscribe = await call('subscription', 'POST', { planId: 'post' });
  assert.equal(subscribe.status, 422);
  assert.equal(subscribe.data.error.code, code);
  assert.equal((await call('account')).data.subscription, null, 'no subscription is stored');
}

test('H4: home delivery without a saved address cannot be quoted or subscribed', async t => {
  const { call, start } = guest(t);
  await start();
  await refused(call, 'no_address');
  await call('account', 'PATCH', { profile:linkedReceiptProfile, pattern:linkedPattern });
  const quote = await call('quote?planId=post');
  assert.deepEqual(quote.data.pricing, { baseAmount: 89000, pickupDiscount: 0, amount: 89000 });
  assert.ok(quote.data.planned > 0);
  assert.equal(quote.data.perReceipt, Math.round(89000 / quote.data.planned), 'H5: the per-receipt figure comes from the same monthly fee');
  assert.equal(quote.data.blocked, null);
  assert.equal((await call('subscription', 'POST', { planId: 'post' })).status, 201);
});

test('M5: an area outside the pilot shows the reason instead of 89,000원 and refuses the subscription', async t => {
  const { call, start } = guest(t);
  await start();
  await call('account', 'PATCH', { profile: { areaId: 'busan-sasang', deliveryAddress: testAddress } });
  await refused(call, 'unsupported_area');
});

test('a schedule with no receivable delivery is refused with its own reason', async t => {
  const { call, start } = guest(t);
  await start();
  await call('account', 'PATCH', { profile:linkedReceiptProfile,
    pattern: { templateId: 'custom', startDate: '2026-11-28', cycle: [{ kind: 'off' }] } });
  const quote = await call('quote?planId=post');
  assert.equal(quote.data.planned, 0);
  await refused(call, 'day_off');
});

test('pickup mode needs a pilot pickup candidate and then gets the pickup discount', async t => {
  const { call, start } = guest(t);
  await start();
  const { areas } = (await call('catalog')).data;
  const pickup = areas.find(area => area.id === 'busan-gangseo').pickups.find(item => item.candidate);
  assert.equal((await call('account', 'PATCH', { profile:{ mode:'pickup', pickupId:pickup.id,
    receiptSchedule:linkedReceiptProfile.receiptSchedule }, pattern:linkedPattern })).status, 200);
  const quote = await call('quote?planId=post');
  assert.deepEqual(quote.data.pricing, { baseAmount: 89000, pickupDiscount: 1500, amount: 87500 });
  assert.equal((await call('subscription', 'POST', { planId: 'post' })).status, 201);
});
