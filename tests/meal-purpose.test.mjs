import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { composeMeal, mealPartPermitted, parseHybridMealIntent, updateMealExclusions } from '../server/meal-design.mjs';

const foods = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url), 'utf8'));
const areaId = 'busan-gangseo';
const mean = (meals, key) => meals.reduce((sum, item) => sum + item.totals[key], 0) / meals.length;
const kgRound = value => Math.round(value * 10) / 10;

test('purpose, preparation and exclusions belong to separate slots', () => {
  for (const [text, expected] of [
    ['요즘 다이어트를 하고 있어.', 'diet'],
    ['체중 좀 줄이려고 저녁 조절 중입니다.', 'diet'],
    ['요즘 벌크업을 하고 있어.', 'bulk'],
    ['근육량을 늘리려고 양을 충분히 먹고 있어요.', 'bulk'],
    ['운동은 안 하니까 평소보다 가볍게 먹을게요.', 'light'],
    ['고단백 식단으로 부탁해요.', 'protein'],
    ['푸짐하게 말고 순한 맛으로.', 'mild'],
  ]) assert.equal(parseHybridMealIntent(text).goal, expected, text);

  const both = parseHybridMealIntent('다이어트 중인데 단백질은 충분히 챙기고 싶고 생선은 빼줘.');
  assert.equal(both.goal, 'diet');
  assert.equal(both.conditions.protein, 'high');
  assert.deepEqual(both.conditions.avoidIngredients, ['생선']);
  const bulk = parseHybridMealIntent('몸무게를 늘리고 싶지만 튀김이랑 매운 건 빼주세요.');
  assert.equal(bulk.goal, 'bulk');
  assert.equal(bulk.conditions.avoidFried, true);
  assert.equal(bulk.conditions.spice, 'mild');
  const avoid = parseHybridMealIntent('새우랑굴 빼고 주세요. 땅콩은 꼭 제외할 필요 없어요.');
  assert.deepEqual(avoid.conditions.avoidIngredients, ['새우','굴']);
  const explicitProtein = parseHybridMealIntent('운동하고 있어서 단백질을 충분히 먹고 싶어요', ['bulk','light']);
  assert.equal(explicitProtein.goal, 'protein');
  assert.equal(explicitProtein.conditions.portion, 'regular');
  assert.deepEqual(parseHybridMealIntent('견과류 들어간 반찬은 담지 말아 주세요.').conditions.avoidIngredients, ['견과류']);
});

test('the same region, allergy, and week produce distinct goal-dependent portions and actual nutrition', () => {
  const weeks = {};
  for (const [goal, phrase] of Object.entries({ diet:'다이어트 중이야', bulk:'벌크업 중이야' })) {
    const { conditions } = parseHybridMealIntent(phrase);
    const recent = [], usage = {};
    for (let index = 0; index < 7; index++) {
      const design = composeMeal({ foods, areaId, goal, conditions, usage, recent,
        preferences:{ allergyStatus:'specified', allergens:['땅콩'] } });
      assert.ok(design);
      assert.ok(design.packing.length >= 4);
      assert.equal(design.totals.weight, kgRound(design.packing.reduce((sum, part) => sum + part.grams, 0)));
      assert.ok(design.parts.every(part => !part.allergens.includes('땅콩')));
      for (const part of design.packing) usage[part.foodId] = (usage[part.foodId] ?? 0) + (part.stockUnits ?? part.quantity);
      recent.push(design);
    }
    weeks[goal] = recent;
  }
  const { diet, bulk } = weeks;
  assert.ok(mean(bulk,'kcal') >= mean(diet,'kcal') * 1.25);
  for (const key of ['weight','carbs','protein']) assert.ok(mean(bulk,key) > mean(diet,key), key);
  assert.notDeepEqual(bulk.map(x => x.parts.map(p => p.foodId)), diet.map(x => x.parts.map(p => p.foodId)));
  for (const week of [diet,bulk]) assert.ok(new Set(week.flatMap(x => x.parts.filter(p => p.category === 'main').map(p => p.foodId))).size >= 5);
});

test('selection uses sourced per-100g values and exclusion updates weight and nutrition using saved snapshots', () => {
  const chosen = foods.filter(item => ['rice-brown','main-chicken','side-broccoli','side-spinach','side-potato'].includes(item.id));
  const rice = chosen.find(item => item.id === 'rice-brown');
  rice.portionGrams = { small:90, regular:130, large:200 };
  rice.nutritionPer100g = { kcal:123, carbs:25.6, protein:2.8, fat:1, sodium:4, fiber:1.6, sugar:null };
  const built = composeMeal({ foods:chosen, areaId, goal:'bulk', conditions:parseHybridMealIntent('벌크업').conditions });
  const part = built.parts.find(item => item.foodId === rice.id);
  assert.equal(part.servingGrams, 200);
  assert.deepEqual(part.nutrition,{ kcal:246, carbs:51.2, protein:5.6, fat:2, sodium:8, fiber:3.2, sugar:null });
  const side = built.parts.find(item => item.category === 'side');
  const excluded = updateMealExclusions(built,[side.foodId]);
  assert.equal(excluded.totals.weight,built.totals.weight-side.servingGrams);
  assert.equal(excluded.totals.kcal,kgRound(built.totals.kcal-side.nutrition.kcal));
  assert.deepEqual(updateMealExclusions(excluded,[]),built);
});

test('expanded nutrition choices do not favor extremely small or oversized purpose meals', () => {
  for (const [goal, phrase, floor, ceiling] of [
    ['light', '가볍게 먹고 싶어요', 225, 480],
    ['bulk', '벌크업용 식단', 565, 865],
  ]) {
    const recent = [], usage = {};
    for (let i = 0; i < 7; i++) {
      const design = composeMeal({ foods, areaId, goal, conditions:parseHybridMealIntent(phrase).conditions, usage, recent });
      assert.ok(design, goal);
      assert.ok(design.totals.kcal >= floor && design.totals.kcal <= ceiling, goal + ' ' + design.totals.kcal);
      recent.push(design);
      for (const part of design.packing) usage[part.foodId] = (usage[part.foodId] ?? 0) + (part.stockUnits ?? part.quantity);
    }
  }
});

test('a gluten declaration without supplier cross-contact verification is screened for wheat allergies', () => {
  const mixedGrain = foods.find(item => item.id === 'rice-multi');
  assert.equal(mealPartPermitted(mixedGrain, { allergens:['밀'] }), false);
  assert.equal(mealPartPermitted(mixedGrain, { allergens:['밀'], allergyStatus:'specified' }), false);
  assert.equal(mealPartPermitted(mixedGrain), true);
});
