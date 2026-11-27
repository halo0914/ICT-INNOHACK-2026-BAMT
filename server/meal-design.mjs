const mealNutrientKeys = ['kcal', 'carbs', 'protein', 'fat', 'sugar', 'sodium'];
const mealCoreNutrientKeys = ['kcal', 'carbs', 'protein', 'fat', 'sodium'];
const mealGoalNotes = {
  balanced: '밥, 메인 요리와 서로 다른 반찬을 고르게 담았어요.',
  protein: '등록된 단백질 수치를 비교해 메인 요리와 반찬을 골랐어요.',
  light: '한 번에 먹는 양과 알려진 열량을 비교해 가볍게 구성했어요.',
  moderate: '확인된 나트륨 수치를 비교해 낮은 쪽을 우선했어요.',
};

const mealIngredientFamilies = [
  { names: ['달걀', '계란', '난류', '난백', '난황', 'egg', 'eggs'], sources: ['마요네즈', 'mayonnaise'] },
  { names: ['대두', '콩', 'soy', 'soya', 'soybean'], members: ['두부', '콩나물', '두유', 'tofu'], sources: ['간장', '된장', '쌈장', '고추장', '콩기름', '대두유', '대두단백', 'soysauce', 'miso'] },
  { names: ['두부', 'tofu'] },
  { names: ['밀', '밀가루', '밀단백질', '소맥', 'wheat'], sources: ['간장', '고추장', '된장', '쌈장', 'soysauce', 'miso'] },
  { names: ['글루텐', 'gluten'], sources: ['밀', '소맥', '보리', '호밀', '간장', '고추장', '된장', 'wheat', 'barley', 'rye', 'soysauce'] },
  { names: ['우유', '유제품', '유당', '버터', '치즈', '카제인', '유청', '분유', '생크림', 'milk', 'dairy', 'butter', 'cheese', 'whey'] },
  { names: ['닭고기', '닭가슴살', '닭', '치킨', 'chicken'] },
  { names: ['소고기', '쇠고기', '한우', '우육', '소불고기', 'beef'] },
  { names: ['돼지고기', '돼지', '돈육', '삼겹살', 'pork'] },
  { names: ['생선', '어류', 'fish'], members: ['고등어', '연어', '명태', '황태', '북어', '대구', '가자미', '참치', '멸치', '가쓰오', '까나리', 'salmon', 'mackerel', 'anchovy', 'pollock', 'tuna'], sources: ['피시소스', '액젓', 'fishsauce'] },
  { names: ['갑각류', 'crustacean', 'shellfish'], members: ['새우', '게', '꽃게', '가재', 'shrimp', 'crab', 'lobster'] },
  { names: ['조개류', '패류', 'shellfish', 'mollusk'], members: ['조개', '굴', '전복', '홍합', '바지락', '가리비', 'oyster', 'mussel', 'clam'], sources: ['굴소스', 'oystersauce'] },
  { names: ['견과류', '견과', 'nuts', 'treenuts'], members: ['땅콩', '호두', '아몬드', '캐슈넛', '잣', '피스타치오', 'peanut', 'almond', 'walnut', 'cashew'] },
  { names: ['참깨', '통깨', '참기름', 'sesame'] },
  { names: ['채소', '야채', 'vegetables'], members: ['브로콜리', '시금치', '콩나물', '감자', '당근', '배추'] },
];

const mealShortIngredientSuffix = /^(?:고기|소스|가루|조림|장|찜|나물|살|육|즙|유|구이|국|탕|전)$/u;

function mealNormalize(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function mealLabels(value) {
  if (Array.isArray(value)) return value.flatMap(mealLabels);
  if (typeof value === 'string') return value.split(/[,;·/\n]/u).map(part => part.trim()).filter(Boolean);
  if (!value || typeof value !== 'object') return [];
  return [value.name, value.label, value.ingredients, value.components, value.subIngredients, value.allergens, value.mayContain]
    .flatMap(mealLabels);
}

function mealHasUnknownIngredients(value) {
  if (Array.isArray(value)) return value.some(mealHasUnknownIngredients);
  if (typeof value === 'string') return /원재료.{0,6}(?:미확인|불명|미공개|없음)|정보\s*없음|ingredients?\s+unknown/iu.test(value);
  if (!value || typeof value !== 'object') return false;
  return value.ingredientsComplete === false || value.unknown === true
    || [value.name, value.label, value.ingredients, value.components, value.subIngredients].some(mealHasUnknownIngredients);
}

const mealFoodContains = (needle, labels, conservative = true) => {
  const term = mealNormalize(needle);
  if (!term) return false;
  const synonyms = new Set([term]);
  for (const group of mealIngredientFamilies) {
    if (group.names.includes(term)) {
      for (const item of [...group.names, ...(group.members ?? []), ...(conservative ? group.sources ?? [] : [])]) synonyms.add(item);
    } else if (conservative && group.members?.includes(term)) {
      // A declared group can conceal a specific member, but one named member
      // does not imply a different member of the same group is present.
      if (labels.some(label => group.names.includes(label))) return true;
    }
  }
  return [...synonyms].some(name => labels.some(label => name.length > 1 ? label.includes(name)
    : label === name || (label.startsWith(name) && mealShortIngredientSuffix.test(label.slice(name.length)))));
};

const mealIngredientLabels = food => [
  food.ingredients, food.mainIngredients, food.allergens, food.mayContain, food.name
].flatMap(mealLabels).map(mealNormalize).filter(Boolean);

const mealIngredientsKnown = food => food.ingredientsComplete === true && Array.isArray(food.allergens)
  && mealLabels(food.ingredients).length > 0 && !mealHasUnknownIngredients(food.ingredients);

export function mealPartPermitted(food, preferences = {}) {
  if (!food) return false;
  const allergens = mealLabels(preferences.allergens);
  const avoids = mealLabels(preferences.avoids);
  if (preferences.allergyStatus === 'specified' && !allergens.length) return false;
  if ((allergens.length || avoids.length) && !mealIngredientsKnown(food)) return false;
  const labels = mealIngredientLabels(food);
  return [...allergens, ...avoids].every(term => !mealFoodContains(term, labels));
}

export function parseMealIntent(text, legacyPreferences = {}) {
  const sentence = String(text ?? '').normalize('NFKC').toLowerCase();
  let goal = 'balanced';
  if (/덜\s*짜|짜지\s*않|저염|나트륨|less salty|lower sodium/u.test(sentence)) goal = 'moderate';
  else if (/가볍게|입맛.{0,8}(?:없|별로)|더부룩|소화.{0,8}(?:안|어렵)|부담.{0,8}(?:덜|없)|light meal/u.test(sentence)) goal = 'light';
  else if (/운동|헬스|단백질|근력|트레이닝|protein|workout/u.test(sentence)) goal = 'protein';
  else if (/체중|식사량.{0,8}(?:줄|적)|소식/u.test(sentence)) goal = 'light';
  else if (!/균형|골고루|보통으로/u.test(sentence)) {
    if (['light', 'small'].includes(legacyPreferences.portion) || legacyPreferences.goal === 'light') goal = 'light';
    else if (['high', 'protein', 'more'].includes(legacyPreferences.protein) || legacyPreferences.goal === 'protein') goal = 'protein';
    else if (['low', 'less'].includes(legacyPreferences.sodium)) goal = 'moderate';
  }
  return { goal, note: mealGoalNotes[goal], provider: 'local' };
}

function mealTotals(parts) {
  const sums = Object.fromEntries(mealNutrientKeys.map(key => {
    const values = parts.map(part => part.nutrition?.[key]);
    return [key, values.every(value => Number.isFinite(value) && value >= 0)
      ? Math.round(values.reduce((sum, value) => sum + value, 0) * 10) / 10
      : null];
  }));
  const weights = parts.map(part => part.servingGrams);
  return { ...sums, weight: weights.every(value => Number.isFinite(value) && value >= 0)
    ? Math.round(weights.reduce((sum, value) => sum + value, 0) * 10) / 10
    : null };
}

export function updateMealExclusions(design, excludedIds) {
  const requested = new Set(Array.isArray(excludedIds) ? excludedIds : []);
  const excluded = design.parts.filter(part => requested.has(part.foodId)).map(part => part.foodId);
  const parts = design.parts.filter(part => !requested.has(part.foodId));
  const risk = parts.some(part => !mealIngredientsKnown(part) || part.crossContact !== 'verified')
    ? '표시된 시연 원재료를 기준으로 거릅니다. 실제 제조 원재료와 교차접촉 여부는 미확인입니다.'
    : '등록된 원재료와 공급 정보를 기준으로 구성했어요.';
  return {
    ...design, excludedIds: excluded, totals: mealTotals(parts),
    packing: parts.map(part => ({ foodId: part.foodId, name: part.name, grams: part.servingGrams, quantity: 1 })),
    riskNote: risk,
  };
}

function mealPartSnapshot(food) {
  return {
    foodId: food.id, name: food.name, category: food.category, servingGrams: food.servingGrams,
    nutrition: Object.fromEntries(mealNutrientKeys.map(key => [key, Number.isFinite(food.nutrition?.[key]) && food.nutrition[key] >= 0
      ? food.nutrition[key] : null])),
    ingredients: structuredClone(food.ingredients ?? []), mainIngredients: [...mealLabels(food.mainIngredients)],
    ingredientsComplete: mealIngredientsKnown(food), allergens: [...mealLabels(food.allergens)],
    mayContain: [...mealLabels(food.mayContain)], crossContact: food.crossContact ?? 'unverified', price: food.price,
    source: structuredClone(food.source ?? null), nutritionBasis: food.nutritionBasis ?? null,
    storage: food.storage ?? null, heating: food.heating ?? null,
  };
}

function mealCandidateRank(food, goal, preferences, repeated, used) {
  const labels = [food.name, food.mainIngredients ?? food.ingredients].flatMap(mealLabels).map(mealNormalize);
  const liked = mealLabels(preferences.likes).some(term => mealFoodContains(term, labels, false));
  const nutrient = food.nutrition ?? {};
  const safe = key => Number.isFinite(nutrient[key]) && nutrient[key] >= 0 ? nutrient[key] : null;
  let points = (liked ? 11 : 0) - repeated * 2.25 - (used / food.stock) * 3;
  points -= mealCoreNutrientKeys.filter(key => safe(key) === null).length * 3.5;
  if (goal === 'protein') points += safe('protein') === null ? -5 : Math.min(safe('protein'), 45) * .68;
  if (goal === 'light') points -= (safe('kcal') ?? 220) * .045 + food.servingGrams * .035;
  if (goal === 'moderate' || ['low', 'less'].includes(preferences.sodium)) points -= (safe('sodium') ?? 280) * .018;
  return { food, points, liked };
}

function mealSideOptions(sides, goal, sideLimit) {
  const limit = Math.min(goal === 'light' ? 2 : 3, sideLimit ?? 3);
  if (limit === 0) return [{ items: [], price: 0, points: 0 }];
  const groups = [];
  for (let a = 0; a < sides.length; a++) {
    if (limit === 1) {
      groups.push([sides[a]]);
      continue;
    }
    for (let b = a + 1; b < sides.length; b++) {
      const pair = [sides[a], sides[b]];
      groups.push(pair);
      if (limit === 3) {
        for (let c = b + 1; c < sides.length; c++) groups.push([...pair, sides[c]]);
      }
    }
  }
  return groups.map(items => ({
    items, price: items.reduce((sum, entry) => sum + entry.food.price, 0),
    points: items.reduce((sum, entry) => sum + entry.points, (items.length - 2) * 3.5),
  }));
}

export function composeMeal({ foods, areaId, preferences = {}, goal = 'balanced', usage = {}, recent = [], phase = 'post', sideLimit, omitSoup = false }) {
  if (!Array.isArray(foods) || !areaId) return null;
  if (!Object.hasOwn(mealGoalNotes, goal)) goal = 'balanced';
  const groups = { rice: [], main: [], side: [], soup: [] };
  const recentIds = recent.flatMap(entry => typeof entry === 'string' ? entry
    : (entry?.parts ?? []).filter(part => !entry.excludedIds?.includes(part.foodId)).map(part => part.foodId)).slice(-48);
  for (const food of foods) {
    if (!food?.id || !Object.hasOwn(groups, food.category) || food.available !== true
      || !Array.isArray(food.areaIds) || !food.areaIds.includes(areaId)
      || (food.phases && !food.phases.includes(phase))
      || !Number.isFinite(food.price) || food.price < 0 || !Number.isFinite(food.servingGrams) || food.servingGrams <= 0
      || !Number.isFinite(food.stock) || !mealPartPermitted(food, preferences)) continue;
    const count = usage instanceof Map ? usage.get(food.id) : usage?.[food.id];
    const used = Number.isFinite(count) && count >= 0 ? count : 0;
    if (used >= food.stock) continue;
    const repeated = recentIds.filter(id => id === food.id).length;
    if (!groups[food.category].some(item => item.food.id === food.id)) {
      groups[food.category].push(mealCandidateRank(food, goal, preferences, repeated, used));
    }
  }
  for (const candidates of Object.values(groups)) candidates.sort((a, b) => a.food.id.localeCompare(b.food.id));
  const sides = mealSideOptions(groups.side, goal, sideLimit);
  const soups = goal === 'light' && !omitSoup ? [null, ...groups.soup] : [null];
  const budget = Number(preferences.budget) > 0 ? Number(preferences.budget) : Infinity;
  let best = null;
  for (const rice of groups.rice) {
    for (const main of groups.main) {
      for (const side of sides) {
        for (const soup of soups) {
          const price = rice.food.price + main.food.price + side.price + (soup?.food.price ?? 0);
          if (price > budget) continue;
          const points = rice.points + main.points + side.points + (soup ? soup.points + 4 : 0);
          if (!best || points > best.points) best = { rice, main, side, soup, points };
        }
      }
    }
  }
  if (!best) return null;
  const chosen = [best.rice, best.main, ...best.side.items, ...(best.soup ? [best.soup] : [])];
  const reasons = [mealGoalNotes[goal], '해당 생활권의 시연 공급 품목과 예산을 확인했어요.'];
  if (chosen.some(item => item.liked)) reasons.push('좋아한다고 알려준 재료를 포함했어요.');
  return updateMealExclusions({ version: 1, goal, parts: chosen.map(item => mealPartSnapshot(item.food)), reasons }, []);
}
