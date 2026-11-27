const mealNutrientKeys = ['kcal', 'carbs', 'protein', 'fat', 'sugar', 'sodium', 'fiber'];
const mealCoreNutrientKeys = ['kcal', 'carbs', 'protein', 'fat', 'sodium'];
const mealGoalNotes = {
  balanced: '밥, 메인 요리와 서로 다른 반찬을 고르게 담았어요.',
  protein: '등록된 단백질 수치를 비교해 메인 요리와 반찬을 골랐어요.',
  light: '한 번에 먹는 양과 알려진 열량을 비교해 가볍게 구성했어요.',
  mild: '매운 양념이 확인된 음식은 제외했어요.',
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
  { names: ['조개류', '패류', '연체류', 'shellfish', 'mollusk'], members: ['조개', '굴', '전복', '홍합', '바지락', '가리비', '문어', '오징어', '주꾸미', 'oyster', 'mussel', 'clam', 'octopus', 'squid'], sources: ['굴소스', 'oystersauce'] },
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

export const mealConditionAvoids = ['달걀','대두','밀','글루텐','우유','닭고기','소고기','돼지고기','오리','생선','고등어','연어','멸치','갑각류','새우','조개류','문어','오징어','견과류','땅콩','참깨','메밀','버섯','마늘','양파','고추','브로콜리','두부','감자','배추','시금치','토마토','김치','해조류'];

export function mealConditionDefaults(goal) {
  return {
    portion: goal === 'light' ? 'small' : 'regular',
    protein: goal === 'protein' ? 'high' : 'regular',
    energy: goal === 'light' ? 'low' : 'regular',
    spice: goal === 'mild' ? 'mild' : 'any',
    avoidFried: goal === 'light', avoidIngredients: [],
  };
}

export function parseMealIntent(text, legacyPreferences = {}) {
  const sentence = String(text ?? '').normalize('NFKC').toLowerCase();
  let goal = 'balanced';
  const spicy = /맵지\s*않|(?:매운|자극적|얼큰한|맵거나).{0,16}(?:피하|말고|빼|싫|않)|순한\s*(?:맛|식단)|담백한|mild/u.test(sentence);
  const wantsLight = /가볍|입맛.{0,12}(?:없|별로|떨어)|더부룩|소화.{0,8}(?:안|어렵)|부담.{0,10}(?:덜|없|스럽지)|무거운.{0,10}(?:싫|말고|피하)|(?:바로|곧)\s*(?:잘|잠)|light meal/u.test(sentence);
  const wantsProtein = /운동|헬스|단백질|근력|트레이닝|protein|workout/u.test(sentence);
  const noPreference = /특별.{0,14}(?:없|아니)|아무거나|상관없|기본으로|균형|골고루|보통으로/u.test(sentence);
  if (spicy) goal = 'mild';
  else if (/덜\s*짜|짜지\s*않|저염|나트륨|less salty|lower sodium/u.test(sentence)) goal = 'moderate';
  else if (wantsLight) goal = 'light';
  else if (wantsProtein) goal = 'protein';
  else if (/체중|식사량.{0,8}(?:줄|적)|소식/u.test(sentence)) goal = 'light';
  else if (!noPreference) {
    if (['light', 'small'].includes(legacyPreferences.portion) || legacyPreferences.goal === 'light') goal = 'light';
    else if (['high', 'protein', 'more'].includes(legacyPreferences.protein) || legacyPreferences.goal === 'protein') goal = 'protein';
    else if (['low', 'less'].includes(legacyPreferences.sodium)) goal = 'moderate';
  }
  const conditions = mealConditionDefaults(goal);
  if (wantsLight) Object.assign(conditions, { portion: 'small', energy: 'low', avoidFried: true });
  if (wantsProtein) conditions.protein = 'high';
  if (/푸짐|든든하게|양이\s*많/u.test(sentence) && !wantsLight) conditions.portion = 'large';
  if (/(?:기름진|튀김|튀긴).{0,12}(?:말고|빼|피|싫)|기름기\s*(?:적|없)/u.test(sentence)) conditions.avoidFried = true;
  const localAliases = { 달걀: '(?:달걀|계란|난류)', 대두: '(?:대두|콩)', 돼지고기: '(?:돼지고기|돈육)', 소고기: '(?:소고기|쇠고기)', 닭고기: '(?:닭고기|치킨)' };
  conditions.avoidIngredients = mealConditionAvoids.filter(food => new RegExp((localAliases[food] ?? food)
    + '(?:은|는|을|를|이|가)?\\s*(?:꼭\\s*)?(?:빼|피하|제외|싫|못\\s*먹|알레르기)', 'u').test(sentence));
  return { goal, conditions, note: mealGoalNotes[goal], provider: 'local' };
}

const mealAliasMap = new Map(mealConditionAvoids.map(name => [name, name]));
for (const [alias, name] of Object.entries({ 계란:'달걀', 난류:'달걀', 콩:'대두', 돈육:'돼지고기',
  쇠고기:'소고기', 치킨:'닭고기', 아몬드:'견과류', 어류:'생선', 유제품:'우유' })) {
  mealAliasMap.set(alias, name);
}
const mealAvoidName = [...mealAliasMap.keys()].sort((a, b) => b.length - a.length).join('|');
const mealAvoidPhrase = new RegExp('(?<![\\p{L}\\p{N}])((?:' + mealAvoidName + ')'
  + '(?:(?:\\s*[,·/]\\s*|\\s*(?:와|과|이랑|랑|하고)\\s*|\\s+(?:그리고|및)\\s+)(?:' + mealAvoidName + '))*)'
  + '(?:은|는|이|가|을|를|도)?\\s*(?:(?:절대|꼭|좀|아예)\\s*)?'
  + '(안\\s*(?:먹|넣)|못\\s*먹|배제|제외|빼|피하|싫|별로|없이|알레르기|알러지)', 'gu');

function explicitMealAvoids(text) {
  const result = new Set();
  for (const match of text.matchAll(mealAvoidPhrase)) {
    const following = text.slice(match.index + match[0].length).split(/[,.;!?]|지만|는데/u, 1)[0];
    if (/^(?:(?!\s+\S+(?:은|는|도)\s).){0,13}(?:아니|않아도|필요\s*없)/u.test(following)) continue;
    for (const [name] of match[1].matchAll(new RegExp(mealAvoidName, 'gu'))) result.add(mealAliasMap.get(name));
  }
  return [...result];
}

export function parseHybridMealIntent(text, hints) {
  const input = String(text ?? '').normalize('NFKC').toLowerCase().trim();
  const base = parseMealIntent(input);
  if (!input) return { ...base, modelStatus: 'not_needed' };
  const clauses = input.split(/[,.!?;\n]+|지만|(?:고|는데)(?=\s+\S+(?:은|는|도|이|가|을|를)\s)/u);
  const any = pattern => clauses.some(clause => pattern.test(clause));
  const trainingStopped = any(/(?:운동|헬스|웨이트|트레이닝)(?:은|는|을|를|도)?\s*(?:안\s*(?:하|해|한|함|가|간)|하지\s*않|못\s*(?:하|해|한)|쉬|끊|그만|접)/u);
  const proteinRejected = any(/(?:고단백|단백질)(?:은|는|을|를|도)?\s*(?:줄이|빼|싫|필요\s*없|원하지|안\s*(?:먹|챙))/u);
  const proteinRequested = any(/단백질.{0,13}(?:위주|충분|중심|보충|챙겨|챙기|많이)/u) && !proteinRejected;
  const spiceAllowed = any(/(?:매운|매콤|맵|자극).{0,24}(?:좋아|괜찮|상관없|(?:싫|피하|제외).{0,12}(?:아니|않))/u);
  const fryingAllowed = any(/(?:튀김|튀긴|기름진).{0,18}(?:좋아|괜찮|상관없|싫.{0,9}(?:아니|않))/u);
  const fullySized = any(/(?:많이\s*먹|푸짐|양이\s*많).{0,10}(?:좋|원|먹고\s*싶)|배부르게|소량.{0,8}(?:아니|싫)/u);
  const explicitNeutral = /특별.{0,15}(?:없|아니)|아무거나|기본으로|골고루|보통으로|평소대로/u.test(input);
  const mildRequested = any(/(?:매운|매콤|맵|자극).{0,18}(?:안\s*먹|원하지|빼|제외|못\s*먹|피하|싫)|자극적이지\s*않|맵지\s*않/u);
  const noFriedRequested = any(/(?:튀김|튀긴|기름진).{0,22}(?:싫|별로|피하|빼|말고|안\s*(?:먹|당기))|기름기를?\s*(?:줄|빼)/u);
  const smallRequested = any(/(?:많이|과하게).{0,12}(?:먹고\s*싶지|싫)|조금만\s*(?:담|먹)|양을?\s*(?:작게|줄여)|소량|과식/u);
  const output = { ...base.conditions, avoidIngredients: explicitMealAvoids(input) };
  if (trainingStopped && !proteinRequested || proteinRejected) output.protein = 'regular';
  if (spiceAllowed) output.spice = 'any';
  if (fryingAllowed) output.avoidFried = false;
  if (mildRequested && !spiceAllowed) output.spice = 'mild';
  if (noFriedRequested && !fryingAllowed) output.avoidFried = true;
  if (smallRequested && !fullySized) Object.assign(output, { portion:'small', energy:'low' });

  const beforeHints = JSON.stringify(output);
  if (!explicitNeutral && Array.isArray(hints)) {
    // Scores sent by the browser cannot grant exemptions. Only allowlisted, positive preferences can enter here.
    if (hints.includes('protein') && !trainingStopped && !proteinRejected) output.protein = 'high';
    if (hints.includes('mild') && !spiceAllowed) output.spice = 'mild';
    if (hints.includes('no-fried') && !fryingAllowed) output.avoidFried = true;
    if ((hints.includes('light') || hints.includes('small')) && !fullySized) Object.assign(output, { portion:'small', energy:'low' });
  }
  const hybrid = JSON.stringify(output) !== beforeHints;
  const goal = output.spice === 'mild' ? 'mild' : base.goal === 'moderate' ? 'moderate'
    : output.energy === 'low' ? 'light' : output.protein === 'high' ? 'protein' : 'balanced';
  return { goal, conditions: output, note: mealGoalNotes[goal], provider: hybrid ? 'hybrid' : 'local',
    modelStatus: hybrid ? 'hybrid' : 'rules' };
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
    spicy: mealSpice(food), fried: mealFried(food),
  };
}

function mealSpice(food) {
  if (Number.isInteger(food.spicy)) return food.spicy;
  return /고추장|고춧가루|매운|청양|김치|매콤/u.test([food.name, ...mealLabels(food.ingredients)].join(' ')) ? 1 : 0;
}
function mealFried(food) {
  return typeof food.fried === 'boolean' ? food.fried : /튀김|튀긴|튀기|돈까스|돈가스/u.test([food.name, food.cookingMethod].join(' '));
}
export function mealIntentPermits(food, conditions, preferences) {
  return (!conditions.avoidFried || !mealFried(food)) && (conditions.spice !== 'mild' || mealSpice(food) === 0)
    && mealPartPermitted(food, { ...preferences, avoids: [...mealLabels(preferences.avoids), ...conditions.avoidIngredients] });
}

function mealCandidateRank(food, goal, conditions, preferences, repeated, used, latest) {
  const labels = [food.name, food.mainIngredients ?? food.ingredients].flatMap(mealLabels).map(mealNormalize);
  const liked = mealLabels(preferences.likes).some(term => mealFoodContains(term, labels, false));
  const nutrient = food.nutrition ?? {};
  const safe = key => Number.isFinite(nutrient[key]) && nutrient[key] >= 0 ? nutrient[key] : null;
  let points = (liked ? (latest && goal !== 'balanced' ? 3 : 11) : 0)
    - repeated * ({ main: 19, rice: 7, side: 8, soup: 10 }[food.category]) - (used / food.stock) * 3;
  points -= mealCoreNutrientKeys.filter(key => safe(key) === null).length * 3.5;
  if (conditions.protein === 'high') points += safe('protein') === null ? -6 : Math.min(safe('protein'), 55) * 1.55;
  if (conditions.energy === 'low') points -= (safe('kcal') ?? 280) * .09 + (safe('fat') ?? 12) * .35;
  if (conditions.portion === 'small') points -= food.servingGrams * .04;
  if (goal === 'moderate' || (!latest && ['low', 'less'].includes(preferences.sodium))) points -= (safe('sodium') ?? 330) * .035;
  return { food, points, liked };
}

function mealBeam(choices) {
  const ranked = choices.sort((a, b) => b.points - a.points || a.price - b.price || a.key.localeCompare(b.key));
  const kept = new Map(ranked.slice(0, 9).map(choice => [choice.key, choice]));
  const cheapest = ranked.reduce((best, choice) => !best || choice.price < best.price ? choice : best, null);
  if (cheapest) kept.set(cheapest.key, cheapest);
  return [...kept.values()];
}

function mealExtend(choices, candidates, budget, bonus = 0) {
  const next = new Map();
  for (const choice of choices) {
    for (const item of candidates) {
      const price = choice.price + item.food.price;
      if (price > budget || choice.items.some(existing => existing.food.id === item.food.id)) continue;
      const items = [...choice.items, item];
      const key = items.map(entry => entry.food.id).sort().join('/');
      if (!next.has(key)) next.set(key, { items, key, price, points: choice.points + item.points + bonus });
    }
  }
  return mealBeam([...next.values()]);
}

export function composeMeal({ foods, areaId, preferences = {}, goal = 'balanced', conditions, usage = {}, recent = [], phase = 'post', sideLimit, omitSoup = false }) {
  if (!Array.isArray(foods) || !areaId) return null;
  if (!Object.hasOwn(mealGoalNotes, goal)) goal = 'balanced';
  const latest = Boolean(conditions);
  const intent = { ...mealConditionDefaults(goal), ...conditions };
  const groups = { rice: [], main: [], side: [], soup: [] }, seen = new Set();
  const recentIds = recent.flatMap(entry => typeof entry === 'string' ? entry
    : (entry?.parts ?? []).filter(part => !entry.excludedIds?.includes(part.foodId)).map(part => part.foodId)).slice(-48);
  for (const food of foods) {
    if (!food?.id || !Object.hasOwn(groups, food.category) || food.available !== true
      || (latest && food.nutritionConfidence === 'unverified')
      || !Array.isArray(food.areaIds) || !food.areaIds.includes(areaId)
      || (food.phases && !food.phases.includes(phase))
      || !Number.isFinite(food.price) || food.price < 0 || !Number.isFinite(food.servingGrams) || food.servingGrams <= 0
      || !Number.isFinite(food.stock) || !mealIntentPermits(food, intent, preferences) || seen.has(food.id)) continue;
    const count = usage instanceof Map ? usage.get(food.id) : usage?.[food.id];
    const used = Number.isFinite(count) && count >= 0 ? count : 0;
    if (used >= food.stock) continue;
    const repeated = recentIds.filter(id => id === food.id).length;
    seen.add(food.id);
    groups[food.category].push(mealCandidateRank(food, goal, intent, preferences, repeated, used, latest));
  }
  for (const candidates of Object.values(groups)) candidates.sort((a, b) => a.food.id.localeCompare(b.food.id));
  const budget = Number(preferences.budget) > 0 ? Number(preferences.budget) : Infinity;
  const withRice = mealExtend([{ items: [], key: '', points: 0, price: 0 }], groups.rice, budget);
  let choices = mealExtend(withRice, groups.main, budget);
  if (latest && intent.protein === 'high' && intent.portion === 'large') {
    choices = mealBeam([...choices, ...mealExtend(choices, groups.main, budget, -23)]);
  }
  const maxSides = Math.min(sideLimit ?? 4, intent.portion === 'small' ? 2 : intent.portion === 'large' ? 4 : 3);
  const minSides = Math.min(2, maxSides);
  const completed = minSides ? [] : [...choices];
  for (let count = 1; count <= maxSides && choices.length; count++) {
    choices = mealExtend(choices, groups.side, budget, count > 2 ? 4 : 0);
    if (count >= minSides) completed.push(...choices);
  }
  if (!omitSoup && goal === 'light') completed.push(...mealExtend(mealBeam([...completed]), groups.soup, budget, 4));
  const best = mealBeam(completed)[0];
  if (!best) return null;
  const chosen = best.items;
  const reasons = [mealGoalNotes[goal], '해당 생활권의 시연 공급 품목과 예산을 확인했어요.'];
  if (chosen.some(item => item.liked)) reasons.push('좋아한다고 알려준 재료를 포함했어요.');
  return updateMealExclusions({ version: 2, goal, parts: chosen.map(item => mealPartSnapshot(item.food)), reasons }, []);
}
