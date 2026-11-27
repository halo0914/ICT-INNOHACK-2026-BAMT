import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';
import { testAddress } from './support/address.mjs';

// V10 H1 / DEMO C: a shift change after the cutoff keeps the locked delivery and reports the conflict.
const night = end => ({ templateId: 'custom', startDate: '2026-11-27',
  cycle: [{ kind: 'night', start: '19:00', end }, { kind: 'off' }, { kind: 'off' }] });

test('DEMO C: a locked 07:35 delivery stays when the shift now ends at 09:00, and the conflict is reported', async t => {
  const DB = openDatabase();
  t.after(() => DB.close());
  const env = { DB, BAMT_TEST_NOW: '2026-11-27T06:30:00Z' };
  let token;
  const call = async (path, method = 'GET', body) => {
    const res = await worker.fetch(new Request('http://bamt.test/api/' + path, { method,
      headers: { ...(token && { authorization: 'Bearer ' + token }), ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }) }), env);
    const data = await res.json();
    assert.ok(res.ok, data.error?.message);
    return data;
  };
  token = (await call('sessions', 'POST')).token;
  await call('account', 'PATCH', { profile: { deliveryAddress: testAddress, commuteMinutes: 35 }, pattern: night('07:00') });
  await call('subscription', 'POST', { planId: 'post' });
  const first = (await call('account')).orders.find(order => order.workDate === '2026-11-27');
  assert.equal(first.receiveAt, '2026-11-27T22:35:00.000Z', '07:35 KST on 11/28');

  env.BAMT_TEST_NOW = '2026-11-27T15:00:00Z'; // 00:00 KST, after the 23:35 cutoff
  assert.equal((await call('account')).orders.find(order => order.id === first.id).status, 'locked');
  assert.deepEqual((await call('pattern-check', 'POST', { pattern: night('07:00') })).conflicts, []);
  const check = await call('pattern-check', 'POST', { pattern: night('09:00') });
  assert.equal(check.conflicts.length, 1);
  assert.equal(check.conflicts[0].receiveAt, '2026-11-27T22:35:00.000Z');
  assert.equal(check.conflicts[0].expectedAt, '2026-11-28T00:35:00.000Z', '09:35 KST');
  assert.equal((await call('account')).pattern.cycle[0].end, '07:00', 'the check saves nothing');

  const saved = await call('account', 'PATCH', { pattern: night('09:00') });
  const kept = saved.orders.find(order => order.id === first.id);
  assert.equal(kept.status, 'locked');
  assert.equal(kept.receiveAt, '2026-11-27T22:35:00.000Z', 'the locked delivery keeps its time');
  assert.deepEqual(kept.scheduleConflict, { expectedAt: '2026-11-28T00:35:00.000Z', reason: null });
});
