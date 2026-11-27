import { ensureTestAddress, linkedPattern, linkedReceiptProfile } from './support/address.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';

const now = '2026-11-27T06:30:00.000Z';
const cycle = [
  ...Array.from({ length: 4 }, () => ({ kind: 'night', start: '19:00', end: '07:00' })),
  { kind: 'off' }, { kind: 'off' }
];
const setup = t => {
  const DB = openDatabase();
  t.after(() => DB.close());
  const env = { DB, BAMT_TEST_NOW: now };
  async function req(path, { method = 'GET', token, body } = {}) {
    if (path === 'subscription' && method === 'POST') await ensureTestAddress(async () => (await req('account', { token })).body.profile, profile => req('account', { method: 'PATCH', token, body: { profile } }));
    const response = await worker.fetch(new Request('http://bamt.test/api/' + path, {
      method,
      headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }), env);
    return { status: response.status, body: await response.json() };
  }
  async function session() {
    const token = (await req('sessions', { method:'POST' })).body.token;
    await req('account', { method:'PATCH', token, body:{ profile:linkedReceiptProfile, pattern:linkedPattern } });
    return token;
  }
  return { req, session, env };
};

test('A, B and E: work dates, isolated holiday override and persisted mock subscription', async t => {
  const { req, session } = setup(t);
  const token = await session();
  const body = { pattern: { startDate: '2026-11-27', templateId: 'fixed-night', cycle, overrides: {} } };
  let result = await req('account?days=30', { method: 'PATCH', token, body });
  assert.equal(result.status, 200);
  assert.equal(result.body.schedule.length, 30);
  assert.equal(result.body.schedule[0].deliveries[0].receiveAt.slice(0, 10), '2026-11-27'); // 11/28 KST
  assert.equal(result.body.schedule[4].kind, 'off');
  assert.equal(result.body.schedule[4].deliveries.length, 0);
  result = await req('subscription', { method: 'POST', token, body: { planId: 'post' } });
  assert.equal(result.status, 201);
  assert.equal(result.body.subscription.payment, 'mock');
  const saved = await req('account?days=30', { token });
  const future = saved.body.orders.find(order => order.id === '2026-11-29-post');
  assert.ok(future?.mealId);
  result = await req('account?days=30', { method: 'PATCH', token, body: {
    pattern: { overrides: { '2026-11-29': { kind: 'off' } } }
  } });
  assert.equal(result.status, 200);
  assert.equal(result.body.orders.find(order => order.id === future.id).status, 'cancelled');
  assert.equal(result.body.orders.find(order => order.id === '2026-11-30-post').receiveAt,
    saved.body.orders.find(order => order.id === '2026-11-30-post').receiveAt);
  assert.equal(result.body.orders.find(order => order.id === '2026-11-30-post').mealId,
    saved.body.orders.find(order => order.id === '2026-11-30-post').mealId);
  assert.equal(future.receipt.areaId, 'busan-gangseo');
  const stranger = await session();
  assert.deepEqual((await req('account', { token: stranger })).body.orders, []);
  assert.equal((await req('orders/' + future.id, { method: 'PATCH', token: stranger, body: { action: 'skip' } })).status, 404);
});

test('C, D and H: filters, delivery scope, invalid input and unavailable backing storage', async t => {
  const { req, session } = setup(t);
  const token = await session();
  const r = await req('account', { method: 'PATCH', token, body: { profile: {
    preferences: { likes: ['닭고기'], avoids: ['생선'], allergens: ['대두'], protein: 'high' }
  } } });
  assert.equal(r.status, 200);
  const { body: catalog } = await req('catalog');
  assert.ok(r.body.recommendations.length);
  const list = r.body.recommendations.map(item => catalog.meals.find(meal => meal.id === item.mealId));
  assert.ok(list.every(meal => !meal.allergens.includes('대두') && !meal.ingredients.includes('생선')));
  assert.ok(r.body.recommendations.every(item => item.reasons.length));
  const forbidden = await req('account', { method: 'PATCH', token, body: { profile: { areaId: 'ulsan' } } });
  assert.equal(forbidden.status, 200);
  assert.equal((await req('subscription', { method: 'POST', token, body: { planId: 'post' } })).status, 422);
  assert.equal((await req('account', { method: 'PATCH', token, body: { pattern: { startDate: '2026-02-31', cycle } } })).status, 400);
  const missing = await worker.fetch(new Request('http://bamt.test/api/account'), {});
  assert.equal(missing.status, 503);
});

test('G: parser previews changes and leaves account untouched with provider offline', async t => {
  const { req, session } = setup(t);
  const token = await session();
  const original = await req('account', { token });
  const result = await req('parse', { method: 'POST', token, body: {
    text: '저녁 7시에 출근하고 아침 7시에 퇴근해. 야간근무 4일 하고 이틀 쉬어. 닭고기는 좋아하는데 생선은 빼줘.',
    consent: true
  } });
  assert.equal(result.status, 200);
  assert.equal(result.body.provider, 'local');
  assert.equal(result.body.pattern.cycle.length, 6);
  assert.equal(result.body.pattern.cycle[0].start, '19:00');
  assert.equal(result.body.pattern.cycle[0].end, '07:00');
  assert.ok(result.body.profile.preferences.avoids.includes('생선'));
  assert.deepEqual((await req('account', { token })).body.pattern, original.body.pattern);
});

test('naturally worded work cycles, clock times and KST start date persist when confirmed', async t => {
  const { req, session } = setup(t);
  const token = await session();
  const preview = text => req('parse', { method: 'POST', token, body: { text } });
  await req('account', { method: 'PATCH', token, body: { pattern: { startDate: '2026-11-25' } } });
  const before = (await req('account', { token })).body.pattern;
  for (const text of ['야간 4일 근무하고 2일 쉬어요.', '4일은 야간, 2일은 휴무예요.']) {
    const r = await preview(text);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.pattern.cycle.map(entry => entry.kind), ['night','night','night','night','off','off']);
  }
  const clocks = (await preview('오후 7시에 출근해서 오전 7시에 퇴근해요.')).body.pattern.cycle;
  assert.equal(clocks[0].start, '19:00');
  assert.equal(clocks[0].end, '07:00');
  const alternate = (await preview('출근 시간은 오후 8시 30분, 퇴근은 오전 6시.')).body.pattern.cycle;
  assert.deepEqual([alternate[0].start, alternate[0].end], ['20:30','06:00']);
  assert.equal((await preview('이번 주기는 오늘부터 시작해요.')).body.pattern.startDate, '2026-11-27');
  const proposal = (await preview('4일은 야간, 2일은 휴무예요. 출근은 오후 8시, 퇴근은 오전 6시. 오늘부터 시작해요.')).body.pattern;
  assert.deepEqual((await req('account', { token })).body.pattern, before);
  const applied = await req('account?days=14', { method: 'PATCH', token, body: { pattern: proposal } });
  assert.equal(applied.status, 200);
  assert.equal(applied.body.schedule[0].startAt, '2026-11-27T11:00:00.000Z');
  assert.equal(applied.body.schedule[0].endAt, '2026-11-27T21:00:00.000Z');
  assert.equal(applied.body.schedule[4].kind, 'off');
  assert.equal((await req('account', { token })).body.pattern.startDate, '2026-11-27');
});

test('H: a legacy key cannot activate an external analyzer', async t => {
  const DB = openDatabase();
  t.after(() => DB.close());
  let attempted = false;
  const env = { DB, BAMT_TEST_NOW: now, BAMT_AI_API_KEY: 'fixture-only',
    BAMT_FETCH_MODEL: async () => { attempted = true; return new Response(null, { status: 503 }); } };
  const signed = await worker.fetch(new Request('http://bamt.test/api/sessions', { method: 'POST' }), env);
  const { token } = await signed.json();
  const reply = await worker.fetch(new Request('http://bamt.test/api/parse', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '저녁 7시에 출근하고 아침 7시에 퇴근해', consent: true })
  }), env);
  const result = await reply.json();
  assert.equal(reply.status, 200);
  assert.equal(attempted, false);
  assert.equal(result.modelStatus, 'rules');
  assert.equal(result.provider, 'local');
  assert.equal(result.pattern.cycle[0].end, '07:00');
});

test('D and E: integrated quote includes pre-shift at home and rejects pickup without that window', async t => {
  const { req, session } = setup(t);
  const token = await session();
  const home = await req('quote?planId=both&days=14', { token });
  assert.equal(home.status, 200);
  assert.ok(home.body.schedule.some(row => row.deliveries.some(order => order.phase === 'pre' && order.receiveAt)));
  const { body: catalog } = await req('catalog');
  const pickup = catalog.areas.find(area => area.id === 'busan-gangseo').pickups[0];
  assert.equal((await req('account', { method: 'PATCH', token, body: {
    profile: { mode: 'pickup', pickupId: pickup.id }
  } })).status, 200);
  const stopped = await req('subscription', { method: 'POST', token, body: { planId: 'both' } });
  assert.equal(stopped.status, 422);
  assert.equal(stopped.body.error.code, 'pickup_hours');
});

test('B: early cutoff locks the exact receipt configuration, even after changing area', async t => {
  const { req, session, env } = setup(t);
  const token = await session();
  const subscribed = await req('subscription', { method: 'POST', token, body: { planId: 'post' } });
  const original = subscribed.body.orders.find(order => order.id === '2026-11-27-post');
  assert.ok(original);
  env.BAMT_TEST_NOW = '2026-11-27T15:30:00.000Z';
  const changed = await req('account', { method: 'PATCH', token, body: { profile: { areaId: 'busan-saha' } } });
  const locked = changed.body.orders.find(order => order.id === original.id);
  assert.equal(locked.status, 'locked');
  assert.deepEqual(locked.receipt, original.receipt);
  assert.equal(locked.receiveAt, original.receiveAt);
  assert.equal((await req('orders/' + original.id, { method: 'PATCH', token, body: { action: 'skip' } })).status, 409);
  assert.ok(changed.body.orders.some(order => order.status === 'planned' && order.receipt.areaId === 'busan-saha'));
});
