import { ensureTestAddress, linkedPattern, linkedReceiptProfile } from './support/address.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';

async function mealQa(t, options = {}) {
  const DB = openDatabase();
  t.after(() => DB.close());
  const env = { DB, BAMT_TEST_NOW: '2026-11-27T06:30Z', ...options };
  let token;
  async function call(path, method = 'GET', input, expected = 200) {
    if (path === 'subscription' && method === 'POST') await ensureTestAddress(async () => (await call('account')).profile, profile => call('account', 'PATCH', { profile }));
    const res = await worker.fetch(new Request('http://bamt.test/api/' + path, {
      method, headers: { ...(token && { authorization: 'Bearer ' + token }),
        ...(input && { 'content-type': 'application/json' }) },
      ...(input && { body: JSON.stringify(input) })
    }), env);
    const value = await res.json();
    assert.equal(res.status, expected, value.error?.message);
    return value;
  }
  token = (await call('sessions', 'POST', null, 201)).token;
  await call('account', 'PATCH', { profile:linkedReceiptProfile, pattern:linkedPattern });
  const design = (stateText, extra = {}) => call('meal-design', 'POST', { stateText, ...extra });
  return { call, design, DB, env };
}

const active = view => view.weekly.flatMap(day => day.deliveries)
  .filter(slot => slot.status === 'planned' && slot.design);
const parts = slot => slot.design.packing.map(part => part.foodId);
const average = (slots, field) => slots.reduce((total, slot) => total + slot.design.totals[field], 0) / slots.length;

test('same guest chooses different meals after state change; clear ignores the older nutrition goal', async t => {
  const { call, design, DB } = await mealQa(t);
  await call('account', 'PATCH', { profile: { preferences: { protein: 'high', allergens: ['달걀'] } } });
  const before = await call('account');
  const light = await design('퇴근하고 바로 잘 거라 너무 무거운 음식은 싫어요');
  const protein = await design('요즘 운동하고 있어서 단백질을 충분히 먹고 싶어요', { reset:true });
  const cleared = await design('', { reset:true });
  assert.equal(light.profile.mealDesign.goal, 'light');
  assert.equal(protein.profile.mealDesign.goal, 'protein');
  assert.equal(cleared.profile.mealDesign.goal, 'balanced');
  assert.ok(active(light).length && active(protein).length);
  assert.notDeepEqual(active(light).map(parts), active(protein).map(parts));
  assert.ok(average(active(light), 'kcal') < average(active(protein), 'kcal'));
  assert.ok(average(active(light), 'protein') < average(active(protein), 'protein'));
  assert.deepEqual(cleared.pattern, before.pattern);
  assert.deepEqual(cleared.profile.preferences.allergens, ['달걀']);
  assert.deepEqual(active(await call('account')).map(parts), active(cleared).map(parts));
  const persisted = await DB.prepare('SELECT profile_json FROM accounts').bind().first();
  assert.ok(!persisted.profile_json.includes('바로 잘 거라'));
  const stored = JSON.parse(persisted.profile_json);
  assert.equal(stored.mealDraft.revision, cleared.profile.mealDesign.revision);
  assert.equal(stored.mealDraft.deliveries.length, active(cleared).length);
});

test('paused subscription never presents a cancelled meal as a new plan', async t => {
  const { call, design } = await mealQa(t);
  await design('운동 중이에요', { allergens: [], allergyStatus: 'none' });
  await call('subscription', 'POST', { planId: 'post', useMealDesign: true }, 201);
  await call('subscription', 'PATCH', { status: 'paused' });
  const result = await design('오늘은 가볍게', { allergens: [], allergyStatus: 'none' });
  assert.equal(result.profile.mealDesign.goal, 'light');
  assert.equal(result.mealPlanSummary.status, 'paused');
  assert.ok(result.weekly.flatMap(day => day.deliveries).filter(row => row.status === 'cancelled').every(row => !row.design && !row.mealId));
  assert.ok(result.orders.some(row => row.status === 'cancelled' && row.design));
});

test('expanded recipe catalog participates in portion, protein, spice and weekly variety decisions', async t => {
  const { call, design } = await mealQa(t);
  const { foods } = await call('catalog');
  const choices = new Map(foods.map(food => [food.id, food]));
  assert.equal(choices.size, foods.length);
  assert.ok(foods.length >= 70 && foods.filter(food => food.available).length >= 70);
  const allergy = { allergyStatus:'specified', allergens:['달걀'] };
  const rows = {};
  for (const [key, sentence] of Object.entries({
    light:'오늘은 부담 없는 음식이 먹고 싶네요.',
    protein:'운동 중이라 단백질을 충분히 먹고 싶어요.',
    mild:'매운 음식이나 자극적인 음식은 피하고 싶어요.',
    balanced:'특별히 원하는 식단은 없어요.'
  })) {
    const response = await design(sentence, { ...allergy, reset:true });
    assert.equal(response.profile.mealDesign.goal, key);
    rows[key] = active(response);
    assert.ok(rows[key].length >= 3);
    for (const slot of rows[key]) {
      for (const selected of parts(slot)) assert.ok(choices.has(selected));
      assert.ok(slot.design.packing.every(({ foodId }) => !choices.get(foodId).allergens.includes('달걀')));
    }
  }
  assert.ok(rows.mild.every(slot => parts(slot).every(id => choices.get(id).spicy === 0)));
  assert.ok(rows.light.every(slot => parts(slot).every(id => !choices.get(id).fried)));
  assert.ok(average(rows.light,'kcal') < average(rows.protein,'kcal'));
  assert.ok(average(rows.light,'protein') < average(rows.protein,'protein'));
  assert.ok(new Set(rows.balanced.flatMap(slot => parts(slot).filter(id => choices.get(id).category === 'main'))).size >= 3);
  assert.ok(Object.values(rows).flat().some(slot => parts(slot).some(id => choices.get(id).image === null)));
});

test('meal design ignores legacy API keys and applies only validated local model hints', async t => {
  let calls = 0;
  const { design } = await mealQa(t, {
    BAMT_AI_API_KEY:'test-secret-only',
    BAMT_FETCH_MODEL: async () => {
      calls++;
      throw new Error('Unexpected outbound inference');
    }
  });
  const neutral = await design('운동하는 중이에요', { modelConsent:true });
  assert.equal(neutral.profile.mealDesign.modelStatus,'rules');
  const model = await design('훈련량이 늘어서 든든한 구성이 좋네요.', {
    modelConsent:true, nlp:{ version:1, domain:'meal', labels:['protein','mild'] }
  });
  assert.equal(model.profile.mealDesign.provider,'hybrid');
  assert.equal(model.profile.mealDesign.modelStatus,'hybrid');
  assert.equal(model.profile.mealDesign.conditions.protein,'high');
  assert.equal(model.profile.mealDesign.conditions.spice,'mild');
  const fallback = await design('가볍게 먹고 싶어요', {
    modelConsent:true, reset:true, nlp:{ version:1, domain:'meal', labels:['mild'], allergens:[], kcal:1 }
  });
  assert.equal(fallback.profile.mealDesign.provider,'local');
  assert.equal(fallback.profile.mealDesign.modelStatus,'rules');
  assert.equal(fallback.profile.mealDesign.goal,'light');
  assert.equal(calls,0);
});

test('an all-locked delivery week keeps the exact saved design and reports the cutoff', async t => {
  const { call, design, env } = await mealQa(t);
  await call('account', 'PATCH', { pattern: { startDate:'2026-11-27',
    cycle:[{kind:'night',start:'19:00',end:'07:00'}, ...Array.from({length:25}, () => ({kind:'off'}))] } });
  await design('요즘 운동하고 있어요');
  const booking = await call('subscription','POST',{planId:'post',useMealDesign:true},201);
  const order = booking.orders[0];
  env.BAMT_TEST_NOW = new Date(Date.parse(order.cutoffAt)+1).toISOString();
  const result = await design('가볍게');
  assert.equal(result.mealPlanSummary.status,'locked');
  assert.equal(result.mealPlanSummary.changed,0);
  const locked = result.orders.find(row => row.id === order.id);
  assert.equal(locked.status,'locked');
  assert.deepEqual(locked.design,order.design);
});

test('saved meal result reports actual nutritional differences and applied conditions for the same guest', async t => {
  const { call, design } = await mealQa(t);
  const allergy = { allergyStatus:'specified', allergens:['땅콩'] };
  const diet = await design('요즘 다이어트를 하고 있어.',allergy);
  const bulk = await design('요즘 벌크업을 하고 있어.');
  const compound = await design('벌크업 중인데 튀긴 음식하고 생선은 빼줘.');
  assert.equal(diet.mealPlanSummary.applied.goal,'diet');
  assert.equal(bulk.mealPlanSummary.applied.goal,'bulk');
  assert.notEqual(bulk.mealPlanSummary.applied.provider,'anthropic');
  assert.deepEqual(bulk.mealPlanSummary.nutrition.before,diet.mealPlanSummary.nutrition.after);
  assert.ok(bulk.mealPlanSummary.changed > 0);
  const { before, after } = bulk.mealPlanSummary.nutrition;
  assert.equal(before.count,after.count);
  for (const name of ['kcal','weight','protein','carbs']) assert.ok(after[name] > before[name],name);
  assert.ok(after.kcal >= before.kcal * 1.25);
  assert.equal(compound.mealPlanSummary.applied.avoidFried,true);
  assert.ok(compound.mealPlanSummary.applied.avoidIngredients.includes('생선'));
  const reread = await call('account');
  assert.deepEqual(reread.mealPlanSummary.applied,compound.mealPlanSummary.applied);
  assert.deepEqual(reread.mealPlanSummary.nutrition.after,compound.mealPlanSummary.nutrition.after);
  assert.deepEqual(reread.profile.preferences.allergens,['땅콩']);
});

test('a midnight shift the following week keeps its pre-shift receipt on the final visible day', async t => {
  const { call, design } = await mealQa(t);
  await call('account','PATCH',{profile:{ receiptSchedule:{ ...linkedReceiptProfile.receiptSchedule, preOffsetMinutes:40 } },
    pattern:{templateId:'custom',startDate:'2026-12-04',
    cycle:[{kind:'night',start:'00:00',end:'09:00'}]}});
  await design('요즘 다이어트를 하고 있어.',{allergens:[],allergyStatus:'none'});
  const view = await call('subscription','POST',{planId:'both',useMealDesign:true},201);
  const lastDate = view.weekly.at(-1);
  const order = lastDate.deliveries.find(slot => slot.id === '2026-12-04-pre');
  assert.equal(lastDate.date,'2026-12-03');
  assert.equal(order?.receiveAt,'2026-12-03T14:20:00.000Z');
  assert.equal(order?.workDate,'2026-12-04');
});
