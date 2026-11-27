import assert from 'node:assert/strict';
import test from 'node:test';
import { composeMeal, mealPartPermitted, parseMealIntent, updateMealExclusions } from '../server/meal-design.mjs';

const areaId = 'busan-gangseo';
const food = (id, name, category, servingGrams, kcal, protein, ingredients, extra = {}) => ({
  id, name, category, servingGrams, nutrition: { kcal, protein, carbs: 1, fat: 1, sugar: 1, sodium: 1 },
  ingredients, allergens: [], mayContain: [], ingredientsComplete: true, crossContact: 'unverified',
  price: 700, stock: 14, available: true, areaIds: [areaId], ...extra,
});
const foods = [
  food('rice-white', '백미밥', 'rice', 130, 159, 3, ['백미', '물']),
  food('rice-brown', '현미밥', 'rice', 160, 199, 4, ['현미', '물']),
  food('main-chicken', '닭가슴살구이', 'main', 105, 173, 32, ['닭가슴살']),
  food('main-tofu', '두부스테이크', 'main', 100, 100, 10, ['두부'], { allergens: ['대두'] }),
  food('main-fish', '고등어구이', 'main', 105, 204, 23, ['고등어'], { allergens: ['어류'] }),
  food('side-egg', '계란말이', 'side', 55, 80, 6, ['계란'], { allergens: ['달걀'] }),
  food('side-broccoli', '브로콜리', 'side', 50, 18, 2, ['브로콜리']),
  food('side-spinach', '시금치나물', 'side', 45, 22, 2, ['시금치']),
  food('side-potato', '감자조림', 'side', 55, 56, 1, ['감자']),
  food('soup-seaweed', '미역국', 'soup', 120, 30, 1, ['미역', '물']),
];

test('A: analyzes everyday Korean intent and builds reproducible distinct designs from the catalog', () => {
  const protein = parseMealIntent('요즘 운동하면서 야간근무를 하고 있어요.');
  const light = parseMealIntent('퇴근하면 입맛이 별로 없고 가볍게 먹고 싶어요.');
  assert.equal(protein.goal, 'protein');
  assert.equal(light.goal, 'light');
  assert.equal(light.provider, 'local');
  assert.ok(!JSON.stringify(light).includes('퇴근하면'));
  assert.equal(parseMealIntent('', { protein: 'high' }).goal, 'protein');
  assert.equal(parseMealIntent('오늘은 덜 짜게 먹고 싶어요').goal, 'moderate');
  assert.equal(parseMealIntent('야간근무 때문에 피곤해요').goal, 'balanced');

  const designed = composeMeal({ foods, areaId, preferences: { likes: ['닭고기'] }, goal: protein.goal });
  const lighter = composeMeal({ foods, areaId, preferences: {}, goal: light.goal });
  assert.deepEqual(designed, composeMeal({ foods: [...foods].reverse(), areaId, preferences: { likes: ['닭고기'] }, goal: protein.goal }));
  assert.ok(designed.parts.some(part => part.foodId === 'main-chicken'));
  assert.ok(lighter.parts.some(part => part.foodId === 'main-tofu'));
  assert.equal(designed.parts.filter(part => part.category === 'rice').length, 1);
  assert.equal(designed.parts.filter(part => part.category === 'main').length, 1);
  assert.ok([2, 3].includes(designed.parts.filter(part => part.category === 'side').length));
  assert.ok(designed.totals.protein > lighter.totals.protein);
  assert.ok(lighter.totals.kcal < designed.totals.kcal);
  assert.ok(designed.parts.every(part => foods.some(registered => registered.id === part.foodId)));
});

test('B: excludes direct, compound, nested and declared cross-contact allergens with legacy avoids', () => {
  const ingredients = [{ name: '양념', ingredients: [{ name: '간장', components: ['대두', '밀'] }] }, '시금치'];
  const withSoy = food('side-soy', '특제 시금치', 'side', 45, 20, 2, ingredients);
  const withUnknown = food('side-unknown', '시금치 조림', 'side', 45, 20, 2, ['시금치'], { ingredientsComplete: false });
  const withEggTrace = food('side-trace', '감자구이', 'side', 45, 20, 2, ['감자'], { mayContain: ['난류'] });
  const prefs = { allergyStatus: 'specified', allergens: ['콩', '계란'], avoids: ['생선'] };
  assert.equal(mealPartPermitted(withSoy, prefs), false);
  assert.equal(mealPartPermitted(withUnknown, prefs), false);
  assert.equal(mealPartPermitted(withEggTrace, prefs), false);
  assert.equal(mealPartPermitted(foods.find(item => item.id === 'main-fish'), prefs), false);
  assert.equal(mealPartPermitted(foods.find(item => item.id === 'side-broccoli'), prefs), true);
  assert.equal(mealPartPermitted(withUnknown, { allergyStatus: 'none' }), true);
  assert.equal(mealPartPermitted({ ...withUnknown, ingredientsComplete: true, ingredients: [{ name: '양념', ingredientsComplete: false }] }, prefs), false);
  const designed = composeMeal({ foods: [...foods, withSoy, withUnknown, withEggTrace], areaId, preferences: prefs, goal: 'protein' });
  assert.ok(designed.parts.every(part => !['main-tofu', 'main-fish', 'side-egg', 'side-soy', 'side-unknown', 'side-trace'].includes(part.foodId)));
  assert.match(designed.riskNote, /교차접촉.*미확인|교차접촉.*확인 전/);
});

test('C–D: excluding an item changes only that item, totals and the packing list, and can be reversed', () => {
  const designed = composeMeal({ foods, areaId, preferences: { likes: ['브로콜리'] }, goal: 'balanced' });
  const broccoli = designed.parts.find(part => part.foodId === 'side-broccoli');
  assert.ok(broccoli);
  const changed = updateMealExclusions(designed, ['side-broccoli', 'unknown', 'side-broccoli']);
  assert.deepEqual(changed.parts, designed.parts);
  assert.deepEqual(changed.excludedIds, ['side-broccoli']);
  assert.deepEqual(changed.packing, designed.packing.filter(part => part.foodId !== 'side-broccoli'));
  assert.equal(changed.totals.kcal, designed.totals.kcal - broccoli.nutrition.kcal);
  assert.equal(changed.totals.protein, designed.totals.protein - broccoli.nutrition.protein);
  assert.equal(changed.totals.weight, designed.totals.weight - broccoli.servingGrams);
  assert.deepEqual(updateMealExclusions(changed, []), designed);
  assert.deepEqual(designed.excludedIds, []);
});

test('inventory capacity, region, phase and legacy budget are strict while recent meals affect variety', () => {
  assert.equal(composeMeal({ foods, areaId: 'unsupported', goal: 'balanced' }), null);
  assert.equal(composeMeal({ foods, areaId, preferences: { budget: 2700 }, goal: 'balanced' }), null);
  const justTwoSides = composeMeal({ foods, areaId, preferences: { budget: 2800 }, goal: 'balanced' });
  assert.equal(justTwoSides.parts.length, 4);
  assert.equal(composeMeal({ foods, areaId, usage: { 'rice-brown': 14, 'rice-white': 14 }, goal: 'balanced' }), null);
  const first = composeMeal({ foods, areaId, goal: 'balanced' });
  const alternate = composeMeal({ foods, areaId, goal: 'balanced', recent: [first] });
  assert.notDeepEqual(alternate.parts.map(part => part.foodId), first.parts.map(part => part.foodId));
  const onlyAfter = foods.map(item => ({ ...item, phases: ['post'] }));
  assert.equal(composeMeal({ foods: onlyAfter, areaId, phase: 'pre', goal: 'balanced' }), null);
});

test('one unknown nutrient leaves only that total unknown and exclusion can restore the known total', () => {
  const partial = foods.map(item => item.id === 'side-broccoli' ? { ...item, nutrition: { ...item.nutrition, sugar: null } } : item);
  const designed = composeMeal({ foods: partial, areaId, preferences: { likes: ['브로콜리'] }, goal: 'balanced' });
  assert.equal(designed.totals.sugar, null);
  assert.equal(typeof designed.totals.kcal, 'number');
  const excluded = updateMealExclusions(designed, ['side-broccoli']);
  assert.equal(typeof excluded.totals.sugar, 'number');
  assert.equal(updateMealExclusions(excluded, []).totals.sugar, null);
});

test('ingredient likes favor the food itself and incomplete totals do not win ties by identifier', () => {
  const sauce = food('main-a-sauce', '간장조림', 'main', 100, 100, 10, ['간장']);
  const tofu = food('main-z-tofu', '두부구이', 'main', 100, 100, 10, ['두부']);
  const unknown = food('side-a-unknown', '멸치볶음', 'side', 70, null, null, ['멸치']);
  const menu = [...foods.filter(item => item.category !== 'main'), sauce, tofu, unknown];
  const chosen = composeMeal({ foods: menu, areaId, goal: 'balanced', preferences: { likes: ['두부'] } });
  assert.ok(chosen.parts.some(item => item.foodId === tofu.id));
  assert.ok(!chosen.parts.some(item => item.foodId === unknown.id));
  assert.ok(Number.isFinite(chosen.totals.kcal));
});
