import { performance } from 'node:perf_hooks';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { composeMeal, mealIntentPermits, parseHybridMealIntent } from '../server/meal-design.mjs';

const areaId = 'busan-gangseo';
const historic = JSON.parse(execFileSync('git', ['show', '39b6abc:data/foods.json'], { encoding:'utf8' }));
const expanded = JSON.parse(readFileSync(new URL('../data/foods.json',import.meta.url),'utf8'));
const goals = {
  diet:'다이어트 중이에요.',
  bulk:'벌크업 중이에요.',
  protein:'단백질 위주로 부탁해요.',
  mild:'매운 거나 튀김은 빼 주세요.',
  light:'퇴근하고 바로 잘 거라 양은 조금만 부탁해요.',
  balanced:'별다른 조건 없어요.',
};
const fixtures = {
  unrestricted: { allergyStatus:'none', allergens:[], avoids:[] },
  limited: { allergyStatus:'specified', allergens:['땅콩'], avoids:['생선'] },
};
const measure = (meals,key) => {
  const values = meals.map(meal => meal.totals[key]).filter(Number.isFinite);
  return values.length === meals.length && meals.length ? Math.round(values.reduce((total,value) => total + value,0) / values.length * 10) / 10 : null;
};
const unique = values => new Set(values).size;
const answers = {};

for (const [dataset,foods] of Object.entries({historic,expanded})) {
  answers[dataset] = { count:foods.length, scenarios:{} };
  const ids = new Set(historic.map(food => food.id));
  for (const [fixture,preferences] of Object.entries(fixtures)) {
    const scenarios = answers[dataset].scenarios[fixture] = {};
    for (const [goal,text] of Object.entries(goals)) {
      const { conditions } = parseHybridMealIntent(text,[],foods);
      const eligible = foods.filter(food => food.areaIds?.includes(areaId) && food.stock > 0 && food.available
        && food.nutritionConfidence !== 'unverified' && mealIntentPermits(food,conditions,preferences));
      const eligibleIds = new Set(eligible.map(food => food.id));
      const recent = [], usage = {};
      const t0 = performance.now();
      for (let delivery = 0; delivery < 21; delivery++) {
        const meal = composeMeal({ foods,areaId,preferences,goal,conditions,usage,recent:recent.slice(-7) });
        if (!meal) break;
        for (const part of meal.packing) usage[part.foodId] = (usage[part.foodId] ?? 0) + (part.stockUnits ?? part.quantity);
        recent.push(meal);
      }
      const msPerMeal = recent.length ? Math.round((performance.now()-t0) / recent.length * 100) / 100 : null;
      const packed = recent.flatMap(meal => meal.packing);
      const mains = recent.flatMap(meal => meal.parts.filter(part => part.category === 'main').map(part => part.foodId));
      const firstWeek = recent.slice(0,7);
      scenarios[goal] = {
        eligible:eligible.length, deliveries:recent.length, distinctMainIds:unique(mains),
        distinctMainIdsFirstWeek:unique(mains.slice(0,7)), distinctFoods:unique(packed.map(part => part.foodId)),
        newFoodsUsed:unique(packed.filter(part => !ids.has(part.foodId)).map(part => part.foodId)),
        distinctMeals:unique(recent.map(meal => meal.packing.map(part => part.foodId).sort().join('/'))),
        restrictionsViolated:packed.filter(part => !eligibleIds.has(part.foodId)).length,
        average:Object.fromEntries(['kcal','protein','carbs','weight'].map(key => [key,measure(firstWeek,key)])),
        example:firstWeek[0]?.parts.map(part => ({ id:part.foodId, name:part.name, grams:part.servingGrams, kcal:part.nutrition.kcal })),
        msPerMeal,
      };
    }
  }
}

console.log(JSON.stringify(answers,null,2));
