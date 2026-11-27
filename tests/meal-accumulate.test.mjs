import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';
import { bamtClaudeMeal } from '../server/claude.mjs';
import { mergeMealDesign, parseHybridMealIntent } from '../server/meal-design.mjs';

// V10 M2·M3: each request changes only what it mentions; food preferences and allergies stay until released.
async function guest(t) {
  const DB = openDatabase();
  t.after(() => DB.close());
  const env = { DB, BAMT_TEST_NOW: '2026-11-27T06:30Z' };
  let token;
  async function call(path, method = 'GET', input, expected = 200) {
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
  let revision = 0;
  const design = async (stateText, extra = {}) => {
    const view = await call('meal-design', 'POST', { stateText, expectedRevision: revision, ...extra });
    revision = view.profile.mealDesign.revision;
    return view.profile;
  };
  return { call, design };
}

test('DEMO D: diet, then spicy exclusion and protein, then bulk-up keeps the food preferences', async t => {
  const { design } = await guest(t);
  assert.equal((await design('요즘 다이어트를 하고 있어요.')).mealDesign.goal, 'diet');
  let profile = await design('매운 음식은 빼주세요.');
  assert.equal(profile.mealDesign.goal, 'diet', 'a spicy exclusion must not remove the diet purpose');
  assert.equal(profile.mealDesign.conditions.spice, 'mild');
  assert.equal(profile.mealDesign.conditions.energy, 'low');
  profile = await design('단백질은 충분히 챙기고 싶어요.');
  assert.equal(profile.mealDesign.goal, 'diet');
  assert.equal(profile.mealDesign.conditions.protein, 'high');
  assert.equal(profile.mealDesign.conditions.spice, 'mild');
  profile = await design('이제 벌크업을 하고 싶어.');
  assert.equal(profile.mealDesign.goal, 'bulk', 'a new purpose replaces the old one');
  assert.equal(profile.mealDesign.conditions.energy, 'high');
  assert.equal(profile.mealDesign.conditions.protein, 'high');
  assert.equal(profile.mealDesign.conditions.spice, 'mild', 'the spicy exclusion stays after the purpose change');
});

test('M2: quick choices combined into one sentence keep every compatible condition', async t => {
  const { design } = await guest(t);
  const profile = await design('요즘 다이어트를 하고 있어요. 매운 음식은 빼주세요.');
  assert.equal(profile.mealDesign.goal, 'diet');
  assert.equal(profile.mealDesign.conditions.spice, 'mild');
});

test('DEMO G / M3: changing only allergies keeps the meal conditions, and allergies are not released by text', async t => {
  const { design } = await guest(t);
  await design('요즘 다이어트를 하고 있어요. 매운 음식은 빼주세요.', { allergyStatus: 'none', allergens: [] });
  let profile = await design('', { allergyStatus: 'specified', allergens: ['달걀'] });
  assert.equal(profile.mealDesign.goal, 'diet', 'an empty request with an allergy change keeps the purpose');
  assert.equal(profile.mealDesign.conditions.spice, 'mild', 'an empty request with an allergy change keeps the spicy exclusion');
  assert.deepEqual(profile.preferences.allergens, ['달걀']);
  profile = await design('이제 매운 음식도 괜찮아요.');
  assert.equal(profile.mealDesign.conditions.spice, 'any', 'an explicit release removes only that condition');
  assert.equal(profile.mealDesign.goal, 'diet');
  assert.deepEqual(profile.preferences.allergens, ['달걀'], 'meal text never changes stored allergies');
});

test('an ingredient exclusion stays until it is released, and reset starts over', async t => {
  const { design } = await guest(t);
  await design('생선은 빼 주세요.');
  let profile = await design('요즘 다이어트를 하고 있어요.');
  assert.deepEqual(profile.mealDesign.conditions.avoidIngredients, ['생선']);
  profile = await design('생선은 빼지 않아도 괜찮아요.');
  assert.deepEqual(profile.mealDesign.conditions.avoidIngredients, []);
  assert.equal(profile.mealDesign.goal, 'diet');
  profile = await design('', { reset: true });
  assert.equal(profile.mealDesign.goal, 'balanced');
  assert.equal(profile.mealDesign.conditions.spice, 'any');
});

test('Claude results merge the same way as local analysis', () => {
  const previous = mergeMealDesign(null, parseHybridMealIntent('요즘 다이어트를 하고 있어요. 매운 음식은 빼주세요.', null, []));
  const text = '이제 벌크업을 하고 싶어.';
  const claude = bamtClaudeMeal({ goal: 'bulk', highProtein: false, size: null, preferred: [], allergies: [], mild: false, noFried: false, excluded: [] },
    text, parseHybridMealIntent(text, null, []), []);
  const merged = mergeMealDesign(previous, claude);
  assert.equal(merged.goal, 'bulk');
  assert.equal(merged.conditions.spice, 'mild');
  assert.equal(merged.provider, 'anthropic');
});
