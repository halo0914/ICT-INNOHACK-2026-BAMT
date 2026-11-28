import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';
import { linkedReceiptProfile } from './support/address.mjs';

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
  await call('account', 'PATCH', { profile:linkedReceiptProfile, pattern:night('07:00') });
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

test('M6: home delivery follows the requested interval and ignores saved sleep times', async () => {
  const { generateSchedule } = await import('../server/schedule.mjs');
  const regions = (await import('../data/regions.json', { with: { type: 'json' } })).default;
  const area = (regions.areas ?? regions).find(item => item.id === 'busan-gangseo');
  const pattern = { startDate: '2026-11-28', cycle: [{ kind: 'night', start: '19:00', end: '07:00' }, { kind: 'off' }] };
  const plan = { phases: ['post'] };
  const slot = profile => generateSchedule({ pattern, area, plan, fromDate: '2026-11-28', days: 1,
    now: Date.parse('2026-11-27T06:30:00Z'), profile:{ mode:'home', ...profile } })[0].deliveries[0];
  assert.equal(slot({}).status, 'planned');
  assert.deepEqual(slot({sleepAt:'07:00', commuteMinutes:35}),slot({}));
  const later = slot({ receiptSchedule:{ mode:'linked', postOffsetMinutes:240 } });
  assert.equal(later.status, 'planned');
  assert.equal(later.receiveAt,'2026-11-29T02:00:00.000Z');
});

test('L2: the demo-only shift option is gone and a saved demo schedule keeps its cycle', async () => {
  const { templates } = await import('../server/schedule.mjs');
  const { patchBamtAccount } = await import('../server/account.mjs');
  assert.ok(!templates.some(item => /시연/.test(item.name)), 'no demo wording in the shift types');
  assert.ok(templates.find(item => item.id === 'three-shift').cycle.some(day => day.kind === 'off'), '3교대 example has days off');
  const demoCycle = [{ kind: 'night', start: '23:10', end: '08:00' }, { kind: 'off' }];
  const saved = { profile: {}, pattern: { templateId: 'late-night-demo', startDate: '2026-11-27', cycle: demoCycle, overrides: {} } };
  const next = patchBamtAccount(saved, { pattern: { templateId: 'late-night-demo' } }, { areas: [] });
  assert.equal(next.pattern.templateId, 'custom');
  assert.deepEqual(next.pattern.cycle, demoCycle);
});

test('L4: days before the schedule start are marked unset instead of rest days', async () => {
  const { generateSchedule } = await import('../server/schedule.mjs');
  const rows = generateSchedule({ pattern: { startDate: '2026-11-28', cycle: [{ kind: 'night', start: '19:00', end: '07:00' }, { kind: 'off' }] },
    profile: {}, area: null, fromDate: '2026-11-26', days: 4, now: Date.parse('2026-11-25T00:00:00Z') });
  assert.deepEqual(rows.map(row => [row.workDate, row.kind, row.beforeStart ?? false]), [
    ['2026-11-26', 'off', true], ['2026-11-27', 'off', true], ['2026-11-28', 'night', false], ['2026-11-29', 'off', false]]);
});
