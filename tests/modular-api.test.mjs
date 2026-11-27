import { ensureTestAddress, linkedPattern, linkedReceiptProfile } from './support/address.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';

function mealFixture(t) {
  const DB = openDatabase();
  t.after(() => DB.close());
  const env = { DB, BAMT_TEST_NOW: '2026-11-27T06:30:00.000Z' };
  async function request(url, method = 'GET', token, input) {
    if (url === 'subscription' && method === 'POST') await ensureTestAddress(async () => (await request('account', 'GET', token)).data.profile, profile => request('account', 'PATCH', token, { profile }));
    const res = await worker.fetch(new Request('http://bamt.test/api/' + url, {
      method,
      headers: { ...(token && { Authorization: 'Bearer ' + token }),
        ...(input !== undefined && { 'Content-Type': 'application/json' }) },
      ...(input !== undefined && { body: JSON.stringify(input) })
    }), env);
    return { status: res.status, data: await res.json() };
  }
  async function guest() {
    const { token } = (await request('sessions','POST')).data;
    assert.equal((await request('account','PATCH',token,{ profile:linkedReceiptProfile, pattern:linkedPattern })).status,200);
    return token;
  }
  return { env, request, guest };
}

test('A, B: current condition produces registered Korean foods on seven receipt dates', async t => {
  const { request, guest } = mealFixture(t);
  const token = await guest();
  const catalog = (await request('catalog')).data;
  assert.ok(catalog.foods.length >= 70);
  const result = await request('meal-design', 'POST', token, {
    stateText: '운동 후 단백질을 먹고 싶어요. QA 문장',
    likes: ['닭고기'], allergens: ['달걀'], allergyStatus: 'specified'
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.profile.mealDesign.goal, 'protein');
  assert.equal(result.data.profile.mealDesign.provider, 'local');
  assert.equal(result.data.weekly.length, 7);
  const items = result.data.weekly.flatMap(day => day.deliveries).filter(row => row.design);
  assert.ok(items.length >= 3);
  assert.equal(result.data.weekly[0].date, '2026-11-27');
  assert.equal(items[0].receiveAt.slice(0, 10), '2026-11-27'); // 11/28 KST
  for (const item of items) {
    assert.ok(item.design.parts.every(part => catalog.foods.some(food => food.id === part.foodId)));
    assert.ok(!item.design.parts.some(part => part.foodId === 'side-egg'));
    assert.equal(item.design.parts.filter(part => part.category === 'rice').length, 1);
    assert.equal(item.design.parts.filter(part => part.category === 'main').length, 1);
  }
  assert.ok(!JSON.stringify(result.data).includes('QA 문장'));
});

test('a condition and allergy-only form keeps legacy food preferences intact', async t => {
  const { request, guest } = mealFixture(t);
  const token = await guest();
  await request('account', 'PATCH', token, { profile: { preferences: { likes: ['브로콜리'], avoids: ['생선'] } } });
  const response = await request('meal-design', 'POST', token, { stateText: '가볍게', allergens: [], allergyStatus: 'none' });
  assert.equal(response.status, 200);
  assert.deepEqual(response.data.profile.preferences.likes, ['브로콜리']);
  assert.deepEqual(response.data.profile.preferences.avoids, ['생선']);
  assert.equal(response.data.profile.mealDesign.goal, 'light');
});

test('C–F: exclusions, nutritional totals and packing survive reads and replanning', async t => {
  const { request, guest } = mealFixture(t);
  const token = await guest();
  await request('meal-design', 'POST', token, {
    stateText: '단백질을 먹고 싶어요. 브로콜리도 담아 주세요.', allergyStatus: 'none', allergens: []
  });
  const subscribed = await request('subscription', 'POST', token, { planId: 'post', useMealDesign: true });
  assert.equal(subscribed.status, 201);
  const order = subscribed.data.orders.find(item => item.design?.parts.some(part => part.foodId === 'side-broccoli'));
  assert.ok(order, 'test must exercise a broccoli delivery');
  const { id, receiveAt, cutoffAt } = order;
  const original = order.design.parts.map(part => part.foodId);
  const minutes = subscribed.data.orders.map(({ id, receiveAt }) => [id, receiveAt]);
  const path = 'orders/' + id;
  const excluded = await request(path, 'PATCH', token, { action: 'exclude-food', foodId: 'side-broccoli' });
  assert.equal(excluded.status, 200);
  const after = excluded.data.orders.find(row => row.id === id).design;
  assert.deepEqual(after.parts.map(part => part.foodId), original);
  assert.deepEqual(after.excludedIds, ['side-broccoli']);
  assert.equal(after.packing.length, order.design.packing.length - 1);
  assert.ok(after.totals.kcal < order.design.totals.kcal);
  const restored = await request(path, 'PATCH', token, { action: 'restore-food', foodId: 'side-broccoli' });
  assert.equal(restored.status, 200);
  const finished = restored.data.orders.find(row => row.id === id).design;
  assert.deepEqual(finished.excludedIds, []);
  assert.deepEqual(finished.totals, order.design.totals);
  assert.deepEqual(finished.packing, order.design.packing);
  await request(path, 'PATCH', token, { action: 'exclude-food', foodId: 'side-broccoli' });
  const replan = await request('meal-design', 'POST', token, {
    stateText: '오늘은 조금 가볍게 먹고 싶어요', likes: [], allergyStatus: 'none', allergens: []
  });
  assert.equal(replan.status, 200);
  const reloaded = (await request('account', 'GET', token)).data;
  const kept = reloaded.orders.find(row => row.id === id);
  assert.deepEqual(kept.design.excludedIds, ['side-broccoli']);
  assert.equal(kept.design.goal, 'light');
  assert.ok(!kept.design.packing.some(part => part.foodId === 'side-broccoli'));
  assert.equal(kept.design.parts.filter(part => part.category === 'side').length,
    order.design.parts.filter(part => part.category === 'side').length);
  assert.equal(kept.receiveAt, receiveAt);
  assert.equal(kept.cutoffAt, cutoffAt);
  assert.deepEqual(reloaded.orders.map(({ id, receiveAt }) => [id, receiveAt]), minutes);
  assert.equal(reloaded.subscription.amount, 89000);
  const stranger = await guest();
  assert.equal((await request(path, 'PATCH', stranger, { action: 'exclude-food', foodId: 'side-broccoli' })).status, 404);
});

test('a new allergy flags a locked meal without editing its order or packing', async t => {
  const { env, request, guest } = mealFixture(t);
  const token = await guest();
  await request('meal-design', 'POST', token, { stateText: '단백질을 먹고 싶어요. 계란도 담아 주세요.', allergens: [], allergyStatus: 'none' });
  const subscription = await request('subscription', 'POST', token, { planId: 'post', useMealDesign: true });
  const old = subscription.data.orders.find(row => row.design?.parts.some(part => part.foodId === 'side-egg'));
  assert.ok(old);
  env.BAMT_TEST_NOW = new Date(Date.parse(old.cutoffAt) + 1).toISOString();
  const result = await request('meal-design', 'POST', token, { stateText: '단백질', likes: [], allergens: ['달걀'], allergyStatus: 'specified' });
  const locked = result.data.orders.find(row => row.id === old.id);
  assert.equal(locked.status, 'locked');
  assert.match(locked.mealSafetyNote, /알레르기/);
  assert.deepEqual(locked.design, old.design);
  assert.ok(result.data.orders.filter(row => row.status === 'planned')
    .every(row => row.design?.packing.every(part => part.foodId !== 'side-egg')));
});

test('F: legacy orders and settings remain readable and locked orders are never rewritten', async t => {
  const { env, request, guest } = mealFixture(t);
  const token = await guest();
  await request('account', 'PATCH', token, { profile: { preferences: { sodium: 'low', allergens: ['생선'] } } });
  const original = await request('subscription', 'POST', token, { planId: 'post' });
  const first = original.data.orders[0];
  assert.ok(first.mealId && !first.design);
  assert.equal(original.data.profile.preferences.allergyStatus, 'specified');
  env.BAMT_TEST_NOW = new Date(Date.parse(first.cutoffAt) + 1).toISOString();
  const revised = await request('meal-design', 'POST', token, {
    stateText: '가볍게', likes: [], allergens: ['생선'], allergyStatus: 'specified'
  });
  assert.equal(revised.status, 200);
  const kept = revised.data.orders.find(order => order.id === first.id);
  assert.equal(kept.status, 'locked');
  assert.equal(kept.mealId, first.mealId);
  assert.equal(kept.design, undefined);
  assert.equal(revised.data.profile.preferences.sodium, 'low');
  assert.ok(revised.data.orders.some(order => order.design && order.status === 'planned'));
  assert.equal((await request('orders/' + first.id, 'PATCH', token, { action: 'exclude-food', foodId: 'side-broccoli' })).status, 409);
});
