import { mealSafetyAllergens } from './meal-design.mjs';

const aliases = {
  '닭고기': ['닭', '닭가슴살', '치킨', 'chicken'],
  '쇠고기': ['소고기', '한우', '불고기', 'beef'],
  '돼지고기': ['돼지', '삼겹살', '돈육', 'pork'],
  '생선': ['어류', '생선살', '연어', '고등어', '황태', '명태', '대구', '가자미', '참치', '멸치', 'fish', 'salmon', 'mackerel'],
  '갑각류': ['게', '새우', '크랩', 'crab', 'shrimp'],
  '조개류': ['조개', '굴', '전복', '홍합', '바지락', '가리비', 'shellfish'],
  '오징어': ['오징어', 'squid'],
  '대두': ['콩', '두부', '대두유', 'soy', 'tofu'],
  '달걀': ['계란', '난류', '달걀흰자', 'egg'],
  '밀': ['밀가루', 'wheat'],
  '글루텐': ['밀', '보리', '호밀', 'wheat', 'gluten', 'rye'],
  '우유': ['유제품', '치즈', '버터', '분유', 'milk', 'dairy'],
  '견과류': ['호두', '땅콩', '아몬드', '캐슈넛', '잣', '피스타치오', 'nuts']
};
const exactSynonyms = new Set(['달걀', '대두', '우유', '닭고기', '쇠고기', '돼지고기', '밀']);
const shortIngredients = new Set(['굴', '밀', '콩', '게', '닭', '잣']);

function normalize(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function labels(value) {
  if (Array.isArray(value)) return value.flatMap(item => typeof item === 'string' ? labels(item) : labels(item?.name));
  if (typeof value === 'string') return value.split(/[,;\/·\n]/u).map(item => item.trim()).filter(Boolean);
  return [];
}

function termForms(term) {
  const form = normalize(term);
  if (!form) return [];
  const exactAlias = Object.entries(aliases).find(([name, values]) => normalize(name) === form
    || values.some(synonym => normalize(synonym) === form));
  if (!exactAlias) return [form];
  const [group, alternatives] = exactAlias;
  // A specific fish or nut is distinct from the other members of its food group.
  // A broadly declared allergen is checked separately by matches.
  return form === normalize(group) || exactSynonyms.has(group) ? [group, ...alternatives].map(normalize) : [form];
}

function matches(term, list) {
  const forms = termForms(term);
  return list.some(raw => {
    const value = normalize(raw);
    if (!value) return false;
    if (forms.some(form => form.length > 1 || shortIngredients.has(form) ? value.includes(form) : value === form)) return true;
    const knownGroup = Object.entries(aliases).find(([group]) => normalize(group) === value);
    if (!knownGroup) return false;
    return knownGroup[1].map(normalize).some(variant => forms.includes(variant));
  });
}

function available(meal, profile, phase) {
  if (meal.available === false || !Number.isFinite(meal.stock) || meal.stock <= 0) return false;
  const phases = meal.phases ?? [meal.phase];
  const areas = meal.areaIds ?? meal.areas ?? meal.regions;
  return phases.includes(phase) && Array.isArray(areas) && areas.includes(profile.areaId);
}

function meetsPreferences(meal, prefs) {
  const allergens = mealSafetyAllergens(prefs);
  const avoids = labels(prefs.avoids);
  const budget = Number(prefs.budget);
  if (budget > 0 && (!Number.isFinite(meal.price) || meal.price > budget)) return false;
  const declarations = [meal.allergensKnown, meal.allergenVerified, meal.allergensVerified];
  const known = Array.isArray(meal.allergens) && declarations.includes(true) && !declarations.includes(false);
  if (allergens.length > 0 && !known) return false;
  const contents = [...labels(meal.ingredients), ...labels(meal.allergens), ...labels(meal.mayContain), meal.name];
  return [...allergens, ...avoids].every(term => !matches(term, contents));
}

function numericPoints(value, goal, maximum, favorLow = false) {
  if (!Number.isFinite(value)) return 0;
  const ratio = favorLow ? (goal - value) / goal : value / goal;
  return Math.max(0, Math.min(maximum, Math.round(ratio * maximum)));
}

function scoreMeal(meal, prefs, recentIds) {
  const contents = [...labels(meal.ingredients), ...labels(meal.tags), meal.name];
  const likes = labels(prefs.likes).filter(term => matches(term, contents));
  const recent = recentIds.slice(-5);
  const reasons = [];
  let score = 50 - recent.filter(id => id === meal.id).length * 14;
  if (recent.at(-1) === meal.id) score -= 24;
  if (likes.length > 0) {
    reasons.push(likes.slice(0, 3).join(', ') + ' 선호를 반영했어요.');
    score += Math.min(likes.length, 3) * 14;
  }

  const { protein, sodium, kcal, weight } = meal.nutrition ?? {};
  const highProtein = ['high', 'more', 'protein', '높게'].includes(prefs.protein) || prefs.goal === 'protein';
  const lowSodium = ['low', 'less', '낮게'].includes(prefs.sodium);
  const lightMeal = ['light', 'small', '가볍게', '적게'].includes(prefs.portion) || prefs.goal === 'light';
  const bigMeal = ['large', 'big', '든든하게', '많이'].includes(prefs.portion);

  if (highProtein && Number.isFinite(protein)) {
    score += numericPoints(protein, 38, 20);
    reasons.push('등록된 1인분 단백질 ' + protein + 'g을 비교했어요.');
  }
  if (lowSodium && Number.isFinite(sodium)) {
    score += numericPoints(sodium, 1400, 20, true);
    reasons.push('등록된 1인분 나트륨 ' + sodium + 'mg을 비교했어요.');
  }
  if ((lightMeal || bigMeal) && Number.isFinite(kcal)) {
    score += numericPoints(kcal, lightMeal ? 900 : 800, 12, lightMeal);
    reasons.push('등록된 1인분 열량 ' + kcal + 'kcal를 비교했어요.');
  }
  if ((lightMeal || bigMeal) && Number.isFinite(weight)) score += numericPoints(weight, lightMeal ? 550 : 500, 8, lightMeal);

  const budget = Number(prefs.budget);
  if (budget > 0 && Number.isFinite(meal.price)) score += numericPoints(meal.price, budget, 8, true);
  if (!recent.includes(meal.id) && recent.length) reasons.push('최근 선택과 겹치지 않는 메뉴예요.');
  if (reasons.length === 0) reasons.push('등록된 재고와 수령 지역을 확인했어요.');
  return { mealId: meal.id, score, reasons };
}

export function recommend(meals, profile, phase = 'post', recentIds = []) {
  const prefs = profile.preferences ?? {};
  return meals.filter(meal => available(meal, profile, phase) && meetsPreferences(meal, prefs))
    .map(meal => scoreMeal(meal, prefs, recentIds))
    .sort((a, b) => b.score - a.score || a.mealId.localeCompare(b.mealId));
}

export function assignMeals(schedule, meals, profile, { now, retained = [], preferred = new Map() } = {}) {
  const counts = new Map(meals.map(meal => [meal.id, meal.stock]));
  const reserve = id => counts.set(id, Number(counts.get(id) ?? 0) - 1);
  for (const order of retained) if (order.status === 'locked' && order.mealId) reserve(order.mealId);
  const retainedIds = new Set(retained.map(order => order.id));
  const mealsById = new Map(meals.map(meal => [meal.id, meal]));
  const recent = [];
  const byId = new Map();
  const deliveries = schedule.flatMap(row => row.deliveries)
    .filter(slot => slot.status === 'planned' && !retainedIds.has(slot.id) && (now === undefined || Date.parse(slot.cutoffAt) > now))
    .sort((a, b) => String(a.receiveAt).localeCompare(String(b.receiveAt)));
  const preferredSlots = deliveries.filter(slot => preferred.has(slot.id))
    .sort((a, b) => Number(Boolean(preferred.get(b.id).manual)) - Number(Boolean(preferred.get(a.id).manual)));
  for (const slot of preferredSlots) {
    const previous = preferred.get(slot.id);
    const meal = mealsById.get(previous.mealId);
    if (!meal || counts.get(meal.id) <= 0 || !available(meal, profile, slot.phase) || !meetsPreferences(meal, profile.preferences ?? {})) continue;
    reserve(meal.id);
    byId.set(slot.id, { ...slot, mealId: meal.id, ...(previous.manual && { manual: true }) });
  }

  for (const delivery of deliveries) {
    const saved = byId.get(delivery.id);
    if (saved) {
      recent.push(saved.mealId);
      continue;
    }
    const options = meals.filter(meal => counts.get(meal.id) > 0);
    const result = recommend(options, profile, delivery.phase, recent);
    const next = result.find(candidate => candidate.mealId !== recent.at(-1)) ?? result[0];
    if (next) {
      reserve(next.mealId);
      recent.push(next.mealId);
      byId.set(delivery.id, { ...delivery, mealId: next.mealId });
    } else {
      byId.set(delivery.id, { ...delivery, status: 'unavailable', reason: '등록된 재고와 식재료 조건에 맞는 메뉴를 찾지 못했어요.' });
    }
  }
  return schedule.map(row => ({ ...row, deliveries: row.deliveries.map(delivery => byId.get(delivery.id) ?? delivery) }));
}
