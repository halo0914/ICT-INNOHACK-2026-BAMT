const mealNutrientKeys = ['kcal', 'carbs', 'protein', 'fat', 'sugar', 'sodium', 'fiber'];
const mealCoreNutrientKeys = ['kcal', 'carbs', 'protein', 'fat', 'sodium'];
const mealGoalNotes = {
  balanced: '밥, 메인 요리와 서로 다른 반찬을 고르게 담았어요.',
  diet: '밥 양과 열량을 조절하고 단백질과 채소 반찬을 고려했어요.',
  bulk: '밥과 메인 요리의 제공량을 늘려 든든하게 구성했어요.',
  protein: '등록된 단백질 수치를 비교해 메인 요리와 반찬을 골랐어요.',
  light: '한 번에 먹는 양과 알려진 열량을 비교해 가볍게 구성했어요.',
  mild: '매운 양념이 확인된 음식은 제외했어요.',
  moderate: '확인된 나트륨 수치를 비교해 낮은 쪽을 우선했어요.',
};

const mealFish = ['고등어', '연어', '명태', '황태', '북어', '대구', '가자미', '참치', '멸치', '갈치', '임연수', '조기',
  '가쓰오', '까나리', 'salmon', 'mackerel', 'anchovy', 'pollock', 'tuna'];
const mealCrab = ['게', '꽃게', '참게', '대게', '홍게', 'crab'];
const mealCrustaceans = ['새우', '가재', 'shrimp', 'lobster', ...mealCrab];
const mealMollusks = ['조개', '굴', '전복', '홍합', '바지락', '가리비', '문어', '낙지', '오징어', '주꾸미', '쭈꾸미',
  'oyster', 'mussel', 'clam', 'octopus', 'squid'];
const mealIngredientFamilies = [
  { names: ['달걀', '계란', '난류', '난백', '난황', 'egg', 'eggs'], sources: ['마요네즈', 'mayonnaise'] },
  { names: ['대두', '콩', 'soy', 'soya', 'soybean'], members: ['두부', '콩나물', '두유', 'tofu'], sources: ['간장', '된장', '쌈장', '고추장', '콩기름', '대두유', '대두단백', 'soysauce', 'miso'] },
  { names: ['두부', 'tofu'] },
  { names: ['밀', '밀가루', '밀단백질', '소맥', 'wheat'], sources: ['글루텐', 'gluten', '간장', '고추장', '된장', '쌈장', 'soysauce', 'miso'] },
  { names: ['글루텐', 'gluten'], sources: ['밀', '소맥', '보리', '호밀', '간장', '고추장', '된장', 'wheat', 'barley', 'rye', 'soysauce'] },
  { names: ['우유', '유제품', '유당', '버터', '치즈', '카제인', '유청', '분유', '생크림', 'milk', 'dairy', 'butter', 'cheese', 'whey'] },
  { names: ['닭고기', '닭가슴살', '닭', '치킨', 'chicken'] },
  { names: ['소고기', '쇠고기', '한우', '우육', '소불고기', 'beef'] },
  { names: ['돼지고기', '돼지', '돈육', '삼겹살', 'pork'] },
  { names: ['육류', '고기'], members: ['닭고기', '닭가슴살', '닭다리살', '소고기', '소불고기', '돼지고기', '돈육', '오리고기', '햄', '소시지', '베이컨'] },
  { names: ['생선', '어류', 'fish'], members: mealFish, sources: ['어묵', '피시소스', '액젓', 'fishsauce'] },
  { names: ['갑각류', 'crustacean', 'shellfish'], members: mealCrustaceans, sources: ['게맛살'] },
  { names: mealCrab, sources: ['게맛살'] },
  { names: ['조개류', '패류', '연체류', 'shellfish', 'mollusk'], members: mealMollusks, sources: ['굴소스', 'oystersauce'] },
  { names: ['해산물', '수산물'], members: ['생선', '어류', '갑각류', '조개류', '패류', '연체류', ...mealFish, ...mealCrustaceans, ...mealMollusks],
    sources: ['어묵', '게맛살', '액젓', '굴소스', '피시소스', 'fishsauce', 'oystersauce'] },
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
  const allergens = mealSafetyAllergens(preferences);
  const avoids = mealLabels(preferences.avoids);
  if (preferences.allergyStatus === 'specified' && !allergens.length) return false;
  if ((allergens.length || avoids.length) && !mealIngredientsKnown(food)) return false;
  const labels = mealIngredientLabels(food);
  return [...allergens, ...avoids].every(term => !mealFoodContains(term, labels));
}

export function mealSafetyAllergens(preferences = {}) {
  return [...new Set([
    ...mealLabels(preferences.allergens),
    ...mealLabels(preferences.pendingAllergies?.map?.(entry => entry.food)),
  ])];
}

export const mealConditionAvoids = ['달걀','대두','밀','글루텐','우유','닭고기','소고기','돼지고기','오리','육류',
  '생선','고등어','연어','멸치','참치','대구','명태','가자미','황태','북어','어묵','해산물','갑각류','새우','게','조개류','조개',
  '굴','홍합','전복','바지락','가리비','문어','오징어','주꾸미','견과류','아몬드','호두','잣','땅콩','참깨','메밀','보리','밀가루',
  '버섯','마늘','양파','고추','브로콜리','두부','감자','고구마','배추','시금치','토마토','김치','해조류','미역','다시마','김',
  '콩나물','숙주','양배추','당근','오이','피망','가지','단호박','호박','연근','우엉','우거지','우무','햄','베이컨','소시지',
  '치즈','버터','마요네즈','간장','된장','고추장','굴소스','젓갈','액젓','수제비','떡','김치볶음','카레','복숭아','사과','키위','참기름'];

export function mealConditionDefaults(goal) {
  return {
    portion: goal === 'light' ? 'small' : goal === 'bulk' ? 'large' : 'regular',
    protein: ['protein','diet','bulk'].includes(goal) ? 'high' : 'regular',
    energy: ['light','diet'].includes(goal) ? 'low' : goal === 'bulk' ? 'high' : 'regular',
    carbs: goal === 'bulk' ? 'high' : 'regular',
    spice: goal === 'mild' ? 'mild' : 'any',
    avoidFried: ['light','mild'].includes(goal), avoidIngredients: [], preferredIngredients: [],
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
for (const [alias, name] of Object.entries({ 계란:'달걀', 난류:'달걀', 콩:'대두', 돈육:'돼지고기', 삼겹살:'돼지고기',
  쇠고기:'소고기', 우육:'소고기', 치킨:'닭고기', 닭:'닭고기', 닭가슴살:'닭고기', 닭다리살:'닭고기',
  어류:'생선', 생선류:'생선', 수산물:'해산물', 해물:'해산물', 유제품:'우유', 견과:'견과류', 넛츠:'견과류',
  조개류:'조개류', 패류:'조개류', 오리고기:'오리', 쭈꾸미:'주꾸미', 고기:'육류', 양송이:'버섯',
  날달걀:'달걀', 삶은계란:'달걀', 모두부:'두부', 밀가루:'밀' })) {
  mealAliasMap.set(alias, name);
}
const mealIngestionReaction = '(?:먹으면|먹고(?:\\s*나면|\\s*나서)?|먹은\\s*뒤(?:에)?|먹었더니|먹었을\\s*때|마시면|마셨더니|섭취(?:하면|한\\s*뒤(?:에)?|했더니))'
  + '[^,.!?;\\n]{0,24}?(?:부작용|이상(?:한\\s*)?\\s*반응|문제(?:가|도)?\\s*(?:생|있)|이상(?:해|하)|두드러기|발진|가려움|가렵|간지러|따갑'
  + '|(?:입술|혀|목|얼굴)(?:이|가)?\\s*(?:부어|붓|부풀)|호흡\\s*곤란|숨(?:이|을)?\\s*(?:차|막|쉬기\\s*어려)'
  + '|구토|토(?:하|해|했)|메스꺼|메슥|배탈|복통|설사|(?:속|배)(?:이|가)?[^,.!?;\\n]{0,8}?(?:불편|아프|아파|뒤집))';
const mealSafetyMention = new RegExp(mealIngestionReaction + '|알레르기|알러지|알러기', 'gu');

function mealExclusionGrammar(aliases) {
  const source = [...aliases.keys()].sort((a, b) => b.length - a.length)
    .map(name => name.replace(/[.*+?^\${}()|[\]\\]/gu, '\\$&')).join('|');
  const item = '(?:' + source + ')(?:류)?';
  const list = item + '(?:(?:\\s*[,·/、+와과]\\s*|\\s*(?:이랑|랑|하고|그리고|또는|및|이나|나)\\s*)' + item + ')*';
  const afterFood = '(?:은|는|이|가|을|를|도|만)?\\s*';
  return {
    aliases, names: new RegExp(source, 'gu'),
    trailing: new RegExp('(?<![\\p{L}\\p{N}])(' + list + ')'
      + '(?:은|는|이|가|을|를|도|만)?\\s*(?:(?:든|들어\\s*(?:간|있는)|넣은)\\s*(?:것|거|건|음식|반찬|메뉴)(?:은|는|이|가|을|를|도|만)?\\s*)?'
      + '(?:(?:절대|꼭|좀|아예|되도록|가급적|가능하면|전부|모두|하나도|일절|다|식판에|도시락에)\\s*)*'
      + '(안\\s*(?:먹|넣|들)|못\\s*먹|들어가면\\s*안|(?:넣|올리|얹|주|담)지\\s*(?:말|마(?=세요|십시오|라|요|$)|않)|먹지\\s*(?:못|않)|먹기\\s*싫|배제|제외|빼|뺀|피하|싫|별로|없(?:이|는|으면|게)|알레르기|알러지|말고|대신|금지|사양|걸러|못\\s*드|멀리\\s*(?:하|해))', 'gu'),
    leading: new RegExp('(?:못\\s*먹는|먹지\\s*못하는|알레르기(?:가)?\\s*있는|빼(?:고 싶|야 하)는|피하는|제외할)\\s*'
      + '(?:음식|재료|것|건|거)?(?:은|는|이|가)?\\s*[:=]?\\s*(' + list + ')'
      + '(?=$|[^\\p{L}\\p{N}]|(?:이야|이에요|예요|입니다|임|이구|이고|이네|이요|야|요)(?:$|[^\\p{L}\\p{N}]))', 'gu'),
    safety: new RegExp('(?<![\\p{L}\\p{N}])(' + list + ')' + afterFood
      + '(?:(?:에|때문에)\\s*)?(?:절대\\s*)?(알레르기|알러지|알러기|못\\s*(?:먹|드)|먹지\\s*못)', 'gu'),
    ingestion: new RegExp('(?<![\\p{L}\\p{N}])(' + list + ')' + afterFood + '(' + mealIngestionReaction + ')', 'gu'),
    preferred: new RegExp('(?<![\\p{L}\\p{N}])(' + list + ')' + afterFood
      + '(?:(?:같은\\s*(?:걸로|것으로|거)|종류|요리|메뉴)\\s*)?'
      + '(?:위주|중심|선호|좋아|(?:더|자주|많이|주로)\\s*(?:넣|먹|담|주세요)|먹고\\s*싶|넣어\\s*(?:줘|주|주세요)|담아\\s*(?:줘|주|주세요))', 'gu'),
  };
}

const mealDefaultGrammar = mealExclusionGrammar(mealAliasMap);
const mealCatalogGrammars = new WeakMap();

function mealGrammarFor(foods) {
  if (!Array.isArray(foods)) return mealDefaultGrammar;
  if (!mealCatalogGrammars.has(foods)) {
    const aliases = new Map(mealAliasMap);
    for (const food of foods) {
      for (const label of mealLabels([food.name, food.mainIngredients, food.ingredients])) {
        const name = label.trim().normalize('NFKC');
        if (/^[가-힣]{2,14}(?: [가-힣]{2,12})?$/u.test(name) && !aliases.has(name)) aliases.set(name,name);
      }
    }
    for (const technique of ['구이','찜','조림','볶음','튀김']) if (!aliases.has(technique)) aliases.set(technique, technique);
    mealCatalogGrammars.set(foods,mealExclusionGrammar(aliases));
  }
  return mealCatalogGrammars.get(foods);
}

function mealMatchedTerms(text, grammar) {
  return [...new Set([...text.matchAll(grammar.names)].map(([name]) => grammar.aliases.get(name)))];
}

export function mealCanonicalRequestedFood(name, foods) {
  return mealGrammarFor(foods).aliases.get(name.normalize('NFKC').trim()) ?? null;
}

function mealTrailingClause(text, match) {
  return text.slice(match.index + match[0].length).split(/[,.;!?]|지만|는데|으나/u, 1)[0].trimStart();
}

function mealNegatedAllergy(tail) {
  return /^(?:(?:가|는|도|이)\s*)?(?:(?:전혀|딱히)\s*)?(?:없|아니)/u.test(tail);
}

function mealSafetyReview(text, foods) {
  const grammar = mealGrammarFor(foods), candidates = new Map();
  const words = String(text ?? '').normalize('NFKC');
  const events = [
    ...words.matchAll(grammar.safety),
    ...words.matchAll(grammar.ingestion),
    ...[...words.matchAll(grammar.leading)].filter(match => /알레르기|못\s*먹/u.test(match[0])),
  ].sort((left, right) => left.index - right.index);
  const covered = [];
  for (const match of events) {
    const explicit = /알레르기|알러지|알러기/u.test(match[2] ?? match[0]);
    const tail = mealTrailingClause(words, match);
    if (explicit && mealNegatedAllergy(tail) || /^(?:는\s*게?\s*아니|지\s*않)/u.test(tail)) continue;
    const terms = mealMatchedTerms(match[1], grammar);
    if (terms.length) covered.push([match.index, match.index + match[0].length]);
    for (const food of terms) {
      if (candidates.get(food) !== 'explicit') candidates.set(food, explicit ? 'explicit' : 'uncertain');
    }
  }
  const unresolved = [...words.matchAll(mealSafetyMention)].some(mention => {
    if (/^알(?:레르기|러지|러기)$/u.test(mention[0]) && mealNegatedAllergy(mealTrailingClause(words, mention))) return false;
    return !covered.some(([start,end]) => mention.index >= start && mention.index + mention[0].length <= end);
  });
  return { pendingAllergies:[...candidates].map(([food, kind]) => ({ food, kind })), unresolvedAllergy:unresolved };
}

export function mealAllergyCandidates(text, foods) {
  return mealSafetyReview(text, foods).pendingAllergies;
}

export function mealRequestedLikes(text, foods) {
  const grammar = mealGrammarFor(foods);
  return [...new Set([...text.matchAll(grammar.preferred)].flatMap(match => {
    const tail = mealTrailingClause(text, match);
    if (/^(?:지\s*않|는\s*게?\s*아니|(?:한|는)?\s*(?:건|게)\s*아니)/u.test(tail)) return [];
    return mealMatchedTerms(match[1], grammar);
  }))];
}

function explicitMealAvoids(text, foods, released = new Set()) {
  text = text.replace(/["'“”‘’]/gu, ' ');
  const result = new Set();
  const grammar = mealGrammarFor(foods);
  const events = [...text.matchAll(grammar.trailing), ...text.matchAll(grammar.leading)].sort((left,right) => left.index-right.index);
  for (const match of events) {
    const tail = mealTrailingClause(text, match);
    const noAllergy = /(?:알레르기|알러지)$/u.test(match[0]) && mealNegatedAllergy(tail);
    if (noAllergy) continue;
    const cancel = !/(?:지\s*(?:말|않)|안\s*(?:먹|넣|들))$/u.test(match[0])
      && /^(?:지\s*말|지\s*않|하지\s*말|할\s*필요\s*없|하지\s*않아도|도?\s*괜찮|는\s*게?\s*아니|은\s*건\s*아니|\S{0,4}\s*(?:건|게|것은)\s*아니|안\s*(?:해|하))/u.test(tail)
      && !/^(?:지\s*않고|도\s*돼)/u.test(tail);
    for (const [name] of match[1].matchAll(grammar.names)) {
      const canonical = grammar.aliases.get(name);
      if (cancel) { result.delete(canonical); released.add(canonical); }
      else { result.add(canonical); released.delete(canonical); }
    }
  }
  return [...result];
}

export function mealRequestedExcludes(text, foods) {
  return explicitMealAvoids(text, foods);
}

function mealPurposeSignals(clauses, topic, qualified) {
  let stated = false, veto = false;
  for (const clause of clauses) {
    const match = topic.exec(clause);
    if (!match) {
      if (qualified.test(clause)) { stated = true; veto = false; }
      continue;
    }
    const tail = clause.slice(match.index + match[0].length);
    if (/^(?:\s*(?:은|는|을|를|이|가|도|용|식단|음식|메뉴|중|의|이유로|위한|거|게|건|것|하려고|할|하는|하고|필요|계속)){0,6}\s*(?:안\s*(?:해|하|할|한|할래|하는|합|먹|넣)|하지\s*않|그만|아니|포기|관뒀|관두|멈췄|쉬|싫|말고|대신|피하|피해|제외|빼|필요\s*없|원치|원하지)/u.test(tail)) {
      stated = false;
      veto = true;
    } else {
      stated = true;
      veto = false;
    }
  }
  return { stated, veto };
}

export function parseHybridMealIntent(text, hints, foods) {
  const input = String(text ?? '').normalize('NFKC').toLowerCase().trim();
  const base = parseMealIntent(input);
  if (!input) return { ...base, modelStatus: 'not_needed', changes: mealNoChanges(), pendingAllergies: [] };
  const clauses = input.split(/[,.!?;\n]+|지만|(?:인|하|했|고 있)는?데|인데|으나|그 대신|(?:(?<!하)고|는데)(?=\s+\S+(?:은|는|도|이|가|을|를)\s)/u);
  const any = pattern => clauses.some(clause => pattern.test(clause));
  const diet = mealPurposeSignals(clauses, /다이\s*어트|감량|컷팅|커팅|체지방\s*(?:감소|관리)|저칼로리|저열량/u,
    /(?:체중|몸무게|몸\s*중량|살|체지방)(?:을|를|도|은|는)?(?:\s*(?:좀|조금|몇\s*(?:키로|킬로|kg)))?\s*(?:빼|줄|낮|감소|관리)|(?:칼로리|열량).{0,9}(?:줄|낮|제한|조절)|(?:고칼로리|고열량).{0,14}(?:피|제외|말고|안\s*먹)/u);
  const bulk = mealPurposeSignals(clauses, /벌\s*크\s*업|증량|증체|덩치\s*(?:키우|불리)|고열량/u,
    /(?:체중|몸무게|근육\s*량|체격|살)(?:을|를|도|은|는)?(?:\s*(?:좀|조금|몇\s*(?:키로|킬로|kg)))?\s*(?:늘|키우|찌우|증가|불리|올리)|(?:탄수화물|탄수)(?:과|와|랑|하고|에)\s*(?:단백질|프로틴).{0,13}(?:충분|늘|많|챙)/u);
  const neither = /(?:다이어트|감량)도.{0,12}(?:벌크업|증량)도.{0,5}(?:아니|안|말고)|(?:벌크업|증량)도.{0,12}(?:다이어트|감량)도.{0,5}(?:아니|안|말고)/u.test(input);
  if (neither) { Object.assign(diet,{stated:false,veto:true}); Object.assign(bulk,{stated:false,veto:true}); }
  const training = /운동|헬스|웨이트|근력|트레이닝|보디빌딩|피트니스|근육|workout/u;
  const trainingStopped = any(/(?:운동|헬스|웨이트|근력|트레이닝)(?:은|는|을|를|도)?\s*(?:안\s*(?:하|해|한|함|가|간)|하지\s*않|못\s*(?:하|해|한)|쉬|끊|그만|접)/u)
    || any(/(?:안|못)\s*하는\s*(?:운동|헬스)|운동할\s*(?:생각|계획).{0,6}없/u);
  const proteinRejected = any(/(?:고단백|단백질|프로틴)(?:은|는|을|를|도)?\s*(?:위주가\s*아니|줄이|빼|싫|필요\s*없|원하지|말고|안\s*(?:먹|챙)|많이.{0,6}(?:않|싫))/u);
  const proteinRequested = any(/고단백|^(?:단백질|프로틴)$|(?:단백질|프로틴).{0,16}(?:위주|충분|중심|보충|챙겨|챙기|많|더|가득|먹고\s*싶)/u) && !proteinRejected;
  const spiceAllowed = any(/(?:매운|매콤|맵|자극).{0,24}(?:좋아|괜찮|먹어도\s*(?:돼|좋)|상관\s*없|(?:싫|피하|제외).{0,12}(?:아니|않))/u);
  const fryingAllowed = any(/(?:튀김|튀긴|기름진).{0,18}(?:좋아|괜찮|먹어도\s*(?:돼|좋)|상관\s*없|싫.{0,9}(?:아니|않)|안\s*(?:뺄|빼|피할)|(?:뺄|피할)\s*필요\s*없)/u);
  const parts = Object.create(null);
  const quantityInput = input.replace(/(?<![\p{L}\p{N}])((?:현미|잡곡|쌀)?밥|주식|반찬)(?:은|는|을|를|이|가|만|도)?\s*(?:(?:양|분량)(?:을|이)?\s*)?(?:조금\s*)?(조금만|적게|줄여|반만|많이|늘려|넉넉히|보통으로|기본으로)/gu,
    (_, name, amount) => {
      parts[name === '반찬' ? 'sidePortion' : 'ricePortion'] = /많|늘|넉넉/u.test(amount) ? 'large'
        : /보통|기본/u.test(amount) ? 'regular' : 'small';
      return ' ';
    });
  const fullySized = /(?:식사량|양|분량)(?:은|는|을|이|가|만|도)?\s*(?:좀\s*)?(?:많|늘|크게)|(?:많이|든든하게)\s*(?:먹고\s*싶|먹을래)|(?:든든하게|푸짐하게)\s*(?:주|해|담|먹을)|배부르게|소량.{0,8}(?:아니|싫)/u.test(quantityInput)
    && !any(/(?:푸짐|든든).{0,10}(?:말고|싫|아니)|많이.{0,12}(?:먹고\s*싶지|싫)/u);
  const regularSized = /(?:식사량|양|분량)(?:은|는|을|이|가|만|도)?\s*(?:보통|일반|기본)(?:량|으로)?/u.test(quantityInput);
  const explicitNeutral = /특별.{0,15}(?:없|아니)|아무거나|기본으로|골고루|보통으로|평소대로|일반적인\s*(?:한식\s*)?(?:도시락|식단)|균형(?:식| 잡힌 식단)/u.test(input);
  const comfort = any(/속(?:이|을)?\s*편/u);
  const mildRequested = comfort || any(/(?:매운|매콤|맵|자극|얼큰).{0,22}(?:안\s*먹|원하지|빼|제외|못\s*먹|피하|싫|말고|없이|줄여|적게)|자극적이지\s*않|맵지\s*않|순한\s*(?:맛|음식|반찬|거|식단)|담백/u);
  const noFriedRequested = any(/(?:튀김|튀긴|기름진|기름기|느끼).{0,30}(?:싫|별로|피하|빼|제외|말고|없이|사양|안\s*(?:먹|당기)|적은|줄)|기름기를?\s*(?:줄|빼)|기름지지\s*않|튀기지\s*않|담백/u);
  const lightVeto = any(/(?:가벼운|가볍게|소량).{0,10}(?:말고|아니|싫|원치|원하지)|적게.{0,12}(?:먹고\s*싶지|싫)/u);
  const lightRequested = !lightVeto && any(/가볍|입맛.{0,12}(?:없|별로|떨어)|입이\s*(?:짧|깔깔)|더부룩|소화.{0,12}(?:안|어렵)|부담.{0,12}(?:덜|없|스럽지|적|되)|속.{0,12}부대|무거운.{0,12}(?:싫|말고|피하|말아|안\s*먹)|(?:바로|곧)\s*(?:잘|잠)|한두\s*입|몇\s*(?:숟가락|입)|간단히\s*(?:때우|먹)|간단하게\s*(?:먹|때우)|light meal/u);
  const smallRequested = !lightVeto && /(?:많이|과하게|많게).{0,14}(?:먹고\s*싶지|싫|말아|말고)|적게\s*(?:먹|주세요|담|주)|조금만\s*(?:담|먹|넣)|(?:식사량|양|분량)(?:은|는|을|이|가|만|도)?\s*(?:조금\s*)?(?:작게|줄|적게|적었|적은|반만)|소량|소식|반\s*공기/u.test(quantityInput);
  const optionalLabels = explicitNeutral ? [] : hints ?? [];
  const activePurpose = diet.stated !== bulk.stated ? (diet.stated ? 'diet' : 'bulk') : null;
  let purpose = activePurpose;
  const componentSize = Boolean(parts.ricePortion || parts.sidePortion);
  const neutralRequest = explicitNeutral && !regularSized && !componentSize;
  const explicitQuantity = proteinRequested || proteinRejected || lightRequested || smallRequested || lightVeto || fullySized || regularSized || componentSize;
  if (!purpose && !diet.stated && !bulk.stated && !explicitQuantity && !diet.veto && !bulk.veto) {
    if (optionalLabels.includes('diet') && !optionalLabels.includes('bulk') && !diet.veto) purpose = 'diet';
    if (optionalLabels.includes('bulk') && !optionalLabels.includes('diet') && !bulk.veto) purpose = 'bulk';
  }
  const released = new Set();
  const avoidIngredients = explicitMealAvoids(input,foods,released).filter(food => food !== '튀김' || !noFriedRequested);
  const preferredIngredients = mealRequestedLikes(input, foods).filter(food => !avoidIngredients.includes(food));
  const safety = mealSafetyReview(input, foods);
  const output = { ...mealConditionDefaults(purpose), avoidIngredients, preferredIngredients, ...parts };
  // A restriction on a named ingredient is not evidence for the food group it belongs to.
  const onlyExclusions = output.avoidIngredients.length > 0 && !purpose && !proteinRequested && !lightRequested && !smallRequested;
  if (proteinRequested || !trainingStopped && !proteinRejected && !explicitNeutral && training.test(input)) output.protein = 'high';
  if (proteinRejected) output.protein = 'regular';
  if (spiceAllowed) output.spice = 'any';
  if (fryingAllowed) output.avoidFried = false;
  if (mildRequested && !spiceAllowed) output.spice = 'mild';
  if (noFriedRequested && !fryingAllowed) output.avoidFried = true;
  if (regularSized) output.portion = 'regular';
  else if (!fullySized && (smallRequested || lightRequested && !purpose)) {
    Object.assign(output, { portion:'small', energy:'low' });
    if (lightRequested && !fryingAllowed) output.avoidFried = true;
  } else if (fullySized) output.portion = 'large';

  const beforeHints = JSON.stringify(output);
  // The allowed preference hints cannot cancel exclusions or inferred quantities in the input.
  if (optionalLabels.includes('protein') && !trainingStopped && !proteinRejected && !onlyExclusions) output.protein = 'high';
  if (optionalLabels.includes('mild') && !spiceAllowed) output.spice = 'mild';
  if (optionalLabels.includes('no-fried') && !fryingAllowed && (!mildRequested || noFriedRequested) && !onlyExclusions) output.avoidFried = true;
  if ((optionalLabels.includes('light') || optionalLabels.includes('small')) && !fullySized && !regularSized && !componentSize && !lightVeto && !purpose && !proteinRequested && !comfort) {
    Object.assign(output, { portion:'small', energy:'low' });
    if (optionalLabels.includes('light') && !fryingAllowed) output.avoidFried = true;
  }
  const hybrid = purpose !== activePurpose || JSON.stringify(output) !== beforeHints;
  const goal = purpose ?? (output.spice === 'mild' ? 'mild' : base.goal === 'moderate' ? 'moderate'
    : output.energy === 'low' ? 'light' : output.protein === 'high' ? 'protein' : 'balanced');
  // What this sentence explicitly asked to change. Earlier choices it does not mention stay as they were.
  const purposeDefaults = mealConditionDefaults(purpose);
  const changes = {
    purpose: purpose ?? (neutralRequest || diet.veto || bulk.veto ? 'none' : goal === 'moderate' ? 'moderate' : null),
    protein: proteinRejected ? 'regular' : proteinRequested || output.protein === 'high' && purposeDefaults.protein !== 'high' ? 'high' : null,
    size: regularSized || lightVeto ? 'regular' : fullySized ? 'large' : output.portion === 'small' ? 'small' : null,
    spice: spiceAllowed ? 'any' : output.spice === 'mild' ? 'mild' : null,
    fried: fryingAllowed ? false : output.avoidFried && !purposeDefaults.avoidFried ? true : null,
    neutral: neutralRequest, added: output.avoidIngredients, released: [...released], liked: preferredIngredients,
    ...parts,
  };
  return { goal, conditions: output, note: mealGoalNotes[goal], provider: hybrid ? 'hybrid' : 'local',
    modelStatus: hybrid ? 'hybrid' : 'rules', changes, ...safety };
}

export function mealNoChanges() {
  return { purpose:null, protein:null, size:null, ricePortion:null, sidePortion:null, spice:null, fried:null, neutral:false, added:[], released:[], liked:[] };
}

// Explicit choices kept for a user's meal design. Older designs saved without choices are read from their conditions.
export function mealChoicesOf(design) {
  if (design?.choices) {
    const { purpose = null, protein = null, size = null, ricePortion = null, sidePortion = null,
      spice = null, fried = null, avoid = [], like = [] } = design.choices;
    return { purpose, protein, size, ricePortion, sidePortion, spice, fried, avoid, like };
  }
  if (!design?.conditions) return null;
  const purpose = ['diet','bulk','moderate'].includes(design.goal) ? design.goal : null;
  const defaults = mealConditionDefaults(purpose);
  const conditions = design.conditions;
  return {
    purpose,
    protein: conditions.protein !== defaults.protein ? conditions.protein : null,
    size: conditions.portion === 'small' ? 'small' : conditions.portion === 'large' && !purpose ? 'large' : null,
    ricePortion: conditions.ricePortion ?? null,
    sidePortion: conditions.sidePortion ?? null,
    spice: conditions.spice === 'mild' ? 'mild' : null,
    fried: conditions.avoidFried && !defaults.avoidFried ? true : null,
    avoid: [...(conditions.avoidIngredients ?? [])],
    like: [...(conditions.preferredIngredients ?? [])],
  };
}

export function mealAnalysisHasChanges(analysis) {
  const changes = analysis.changes ?? mealNoChanges();
  return ['purpose','protein','size','ricePortion','sidePortion','spice','fried'].some(key=>changes[key] != null) || changes.neutral
    || ['added','released','liked'].some(key=>changes[key]?.length > 0) || Boolean(analysis.pendingAllergies?.length);
}

export function releaseMealCondition(design, key, value) {
  const choices = mealChoicesOf(design);
  if (!choices) return design;
  if (key === 'avoid' || key === 'like') choices[key] = choices[key].filter(food => food !== value);
  else choices[key] = null;
  const {goal, conditions} = mealConditionsFromChoices(choices);
  return { goal, conditions, choices, note:mealGoalNotes[goal], provider:'local', modelStatus:'not_needed' };
}

export function mealChangesBetween(previous, next) {
  const old = mealChoicesOf(previous.profile.mealDesign) ?? {};
  const current = mealChoicesOf(next.profile.mealDesign) ?? {};
  const labels = {
    purpose: { diet:'다이어트', bulk:'벌크업', moderate:'저염 식단' },
    protein: { high:'고단백', regular:'일반 단백질' },
    size: { large:'식사량 증가', small:'식사량 감소', regular:'일반 식사량' },
    ricePortion: { large:'밥 양 증가', small:'밥 양 감소', regular:'일반 밥 양' },
    sidePortion: { large:'반찬 양 증가', small:'반찬 양 감소', regular:'일반 반찬 양' },
    spice: { mild:'매운 음식 제외', any:'매운 음식 제한 해제' },
    fried: { true:'튀김 제외', false:'튀김 제한 해제' },
  };
  const difference = [];
  for (const [key, choices] of Object.entries(labels)) {
    if ((old[key] ?? null) === (current[key] ?? null)) continue;
    if (current[key] !== null && choices[current[key]]) difference.push(choices[current[key]]);
    else if (choices[old[key]]) difference.push(choices[old[key]] + ' 해제');
  }
  for (const [key, term] of [['avoid','제외'],['like','선호']]) {
    for (const food of current[key] ?? []) if (!(old[key] ?? []).includes(food)) difference.push(food + ' ' + term + ' 추가');
    for (const food of old[key] ?? []) if (!(current[key] ?? []).includes(food)) difference.push(food + ' ' + term + ' 해제');
  }
  const oldAllergens = previous.profile.preferences.allergens ?? [];
  const newAllergens = next.profile.preferences.allergens ?? [];
  for (const food of newAllergens) if (!oldAllergens.includes(food)) difference.push(food + ' 알레르기 등록');
  for (const food of oldAllergens) if (!newAllergens.includes(food)) difference.push(food + ' 알레르기 해제');
  return difference;
}

export function mealConditionsFromChoices(choices) {
  const conditions = { ...mealConditionDefaults(choices.purpose) };
  if (choices.protein) conditions.protein = choices.protein;
  if (choices.size === 'small') Object.assign(conditions, { portion:'small', energy:'low' });
  if (choices.size === 'large' || choices.size === 'regular') conditions.portion = choices.size;
  if (choices.ricePortion) conditions.ricePortion = choices.ricePortion;
  if (choices.sidePortion) conditions.sidePortion = choices.sidePortion;
  if (choices.spice === 'mild') conditions.spice = 'mild';
  if (typeof choices.fried === 'boolean') conditions.avoidFried = choices.fried;
  conditions.avoidIngredients = [...choices.avoid];
  conditions.preferredIngredients = [...choices.like];
  const goal = choices.purpose ?? (conditions.spice === 'mild' ? 'mild' : conditions.energy === 'low' ? 'light'
    : conditions.protein === 'high' ? 'protein' : 'balanced');
  return { goal, conditions };
}

export function mergeMealDesign(previous, analysis) {
  const changes = { ...mealNoChanges(), ...analysis.changes };
  const prior = mealChoicesOf(previous);
  const fresh = { purpose:null, protein:null, size:null, ricePortion:null, sidePortion:null, spice:null, fried:null, avoid:[], like:[] };
  const base = prior ?? fresh;
  const released = new Set(changes.released);
  const safety = new Set((analysis.pendingAllergies ?? []).map(({ food }) => food));
  const choices = {
    purpose: changes.purpose === 'none' ? null : changes.purpose ?? base.purpose,
    protein: changes.protein ?? (changes.neutral ? null : base.protein),
    size: changes.size ?? (changes.neutral ? null : base.size),
    ricePortion: changes.ricePortion ?? (changes.neutral ? null : base.ricePortion),
    sidePortion: changes.sidePortion ?? (changes.neutral ? null : base.sidePortion),
    spice: changes.spice ?? base.spice,
    fried: changes.fried ?? base.fried,
    avoid: [...new Set([...base.avoid.filter(food => !released.has(food)), ...changes.added.filter(food => !safety.has(food))])],
    like: [...new Set([...base.like, ...changes.liked])],
  };
  const derived = mealConditionsFromChoices(choices);
  const { goal, conditions } = prior ? derived : { goal:analysis.goal, conditions: {
    ...analysis.conditions, avoidIngredients:choices.avoid, preferredIngredients:choices.like,
  } };
  const { changes: _changes, pendingAllergies: _pending, unresolvedAllergy: _unresolved, ...rest } = analysis;
  return { ...rest, goal, conditions, note: mealGoalNotes[goal] ?? analysis.note, choices };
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
    packing: parts.map(part => ({ foodId: part.foodId, name: part.name, grams: part.servingGrams, quantity: 1,
      ...(Number.isFinite(part.stockUnits) && part.stockUnits !== 1 && { stockUnits: part.stockUnits }) })),
    riskNote: risk,
  };
}

function mealPartSnapshot({ food, grams, nutrition, stockUnits, price, matchedPreferences }) {
  return {
    foodId: food.id, name: food.name, category: food.category, servingGrams: grams,
    nutrition,
    ingredients: structuredClone(food.ingredients ?? []), mainIngredients: [...mealLabels(food.mainIngredients)],
    ingredientsComplete: mealIngredientsKnown(food), allergens: [...mealLabels(food.allergens)],
    mayContain: [...mealLabels(food.mayContain)], crossContact: food.crossContact ?? 'unverified', price, stockUnits,
    ...(Number.isFinite(food.estimatedCost) && food.estimatedCost >= 0 && { estimatedCost: Math.ceil(food.estimatedCost * stockUnits) }),
    source: structuredClone(food.source ?? null), nutritionBasis: food.nutritionBasis ?? null,
    storage: food.storage ?? null, heating: food.heating ?? null,
    cookingMethod: food.cookingMethod ?? null, matchedPreferences,
    spicy: mealSpice(food), fried: mealFried(food), ...(food.seasoningKnown === false && { seasoningKnown:false }),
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
  return (!conditions.avoidFried || !mealFried(food))
    && (conditions.spice !== 'mild' || food.seasoningKnown !== false && mealSpice(food) === 0)
    && mealPartPermitted(food, { ...preferences, avoids: [...mealLabels(preferences.avoids), ...mealLabels(conditions.avoidIngredients)] });
}

export const mealPackCapacity = 730;
const mealPortionBounds = {
  rice: { small:.73, large:1.55, min:70, max:250 },
  main: { small:.82, large:1.35, min:55, max:175 },
  side: { small:.78, large:1.18, min:25, max:90 },
  soup: { small:.75, large:1.10, min:65, max:220 },
};

function mealServing(food, tier) {
  const declared = food.portionGrams?.[tier];
  if (Number.isInteger(declared) && declared > 0 && declared <= mealPackCapacity) return declared;
  if (tier === 'regular') return food.servingGrams;
  const { min, max, [tier]:ratio } = mealPortionBounds[food.category];
  return Math.min(max, Math.max(min, Math.round(food.servingGrams * ratio / 5) * 5));
}

function mealServingNutrition(food, grams) {
  return Object.fromEntries(mealNutrientKeys.map(key => {
    const perHundred = food.nutritionPer100g;
    const per100g = perHundred && Object.hasOwn(perHundred,key);
    const amount = per100g ? perHundred[key] : food.nutrition?.[key];
    return [key, Number.isFinite(amount) && amount >= 0
      ? Math.round(amount * grams / (per100g ? 100 : food.servingGrams) * 10) / 10 : null];
  }));
}

function mealOfferTiers(category, goal, conditions) {
  const override = category === 'rice' ? conditions.ricePortion : category === 'side' ? conditions.sidePortion : null;
  if (override) return [override];
  if (conditions.portion === 'small') return ['small'];
  if (conditions.portion === 'large' && goal !== 'bulk') return ['rice','main'].includes(category) ? ['large'] : ['regular'];
  if (goal === 'diet') return category === 'rice' ? ['small','regular'] : ['regular'];
  if (goal === 'bulk') {
    if (conditions.portion !== 'large') return ['regular'];
    return ['rice','main'].includes(category) ? ['large','regular'] : ['regular'];
  }
  return ['regular'];
}

export function mealPreferenceMatches(food, term) {
  if (!food) return false;
  const labels = [food.name, food.mainIngredients ?? food.ingredients, food.cookingMethod]
    .flatMap(mealLabels).map(mealNormalize);
  return mealFoodContains(term, labels, false);
}

function mealCandidateRank(food, grams, goal, conditions, preferences, repeated, used, latest) {
  const labels = [food.name, food.mainIngredients ?? food.ingredients].flatMap(mealLabels).map(mealNormalize);
  const matchedPreferences = mealLabels(conditions.preferredIngredients).filter(term => mealPreferenceMatches(food, term));
  const liked = matchedPreferences.length > 0 || mealLabels(preferences.likes).some(term => mealPreferenceMatches(food, term));
  const nutrition = mealServingNutrition(food, grams);
  const safe = key => nutrition[key];
  let points = (liked ? (latest && goal !== 'balanced' ? 3 : 11) : 0)
    - repeated * ({ main: 24, rice: 7, side: 8, soup: 10 }[food.category]) - (used / food.stock) * 3;
  if (matchedPreferences.length) points += food.category === 'main' ? 48 : 12;
  points -= mealCoreNutrientKeys.filter(key => safe(key) === null).length * 3.5;
  if (conditions.protein === 'high') points += safe('protein') === null ? -6 : Math.min(safe('protein'), 50) * (goal === 'diet' ? .75 : 1.25);
  if (goal === 'diet') {
    const fiber = Math.min(safe('fiber') ?? 0, 7);
    const veg = food.category === 'side' && labels.some(label => mealFoodContains('채소',[label]));
    points += fiber * 1.1 + (veg ? 3 : 0);
    points -= (safe('kcal') ?? 210) * .045 + (safe('fat') ?? 12) * .42;
  } else if (conditions.energy === 'low') points -= (safe('kcal') ?? 210) * .075 + (safe('fat') ?? 12) * .35;
  if (goal === 'bulk' && conditions.carbs === 'high' && food.category === 'rice') points += Math.min(safe('carbs') ?? 0, 65) * .58;
  if (goal === 'bulk' && food.category === 'main') points += (safe('protein') ?? 0) * .18 - (safe('fat') ?? 0) * .15;
  if (conditions.portion === 'small') points -= grams * .035;
  if (goal === 'moderate' || (!latest && ['low', 'less'].includes(preferences.sodium))) points -= (safe('sodium') ?? 330) * .035;
  const stockUnits = grams / food.servingGrams;
  return { food, grams, nutrition, stockUnits, price: Math.ceil(food.price * stockUnits), points, liked, matchedPreferences };
}

function mealBeam(choices, fit = () => 0) {
  const scores = new Map(choices.map(choice => [choice, choice.points + fit(choice)]));
  const ranked = choices.sort((a, b) => scores.get(b) - scores.get(a) || a.price - b.price || a.key.localeCompare(b.key));
  const kept = new Map(ranked.slice(0, 12).map(choice => [choice.key, choice]));
  const cheapest = ranked.reduce((best, choice) => !best || choice.price < best.price ? choice : best, null);
  if (cheapest) kept.set(cheapest.key, cheapest);
  return [...kept.values()];
}

function mealExtend(choices, candidates, budget, bonus = 0, fit) {
  const next = new Map();
  for (const choice of choices) {
    for (const item of candidates) {
      const price = choice.price + item.price, weight = choice.weight + item.grams;
      if (price > budget || weight > mealPackCapacity || choice.items.some(existing => existing.food.id === item.food.id)) continue;
      const items = [...choice.items, item];
      const key = items.map(entry => entry.food.id + ':' + entry.grams).sort().join('/');
      if (!next.has(key)) next.set(key, { items, key, price, weight, points: choice.points + item.points + bonus });
    }
  }
  return mealBeam([...next.values()], fit);
}

const mealObjective = {
  diet: { kcal:[380,535,.11], protein:[27,60,.6], weight:[260,460,.04], fiber:[4,15,.3], fat:[5,23,.35] },
  bulk: { kcal:[635,825,.43], protein:[40,85,.65], weight:[420,650,.05], carbs:[65,120,.34], fat:[10,40,.34] },
  protein: { kcal:[430,690,.025], protein:[35,65,.55], weight:[280,540,.018] },
  light: { kcal:[265,430,.37], protein:[18,55,.63], weight:[190,345,.045], fat:[2,22,.12] },
};

function mealObjectiveScore(choice, goal, conditions, fraction = 1) {
  const objective = mealObjective[goal];
  if (!objective || (goal === 'diet' || goal === 'bulk') && conditions.portion === 'small') return 0;
  return Object.entries(objective).reduce((score,[key, [min,max,factor]]) => {
    const values = key === 'weight' ? [choice.weight] : choice.items.map(item => item.nutrition[key]);
    if (values.some(value => value === null)) return score - 2;
    const sum = values.reduce((total,value) => total + value, 0);
    const lower = min * fraction, upper = max * fraction;
    return score - (sum < lower ? lower - sum : sum > upper ? sum - upper : 0) * factor;
  }, 0);
}

const mealMainFamilies = [
  ['chicken', /닭|치킨|chicken/u],
  ['pork', /돼지|돈육|삼겹살|갈매기살|동파육|돈[까가]스|제육|탕수육|족발|pork/u],
  ['beef', /소고기|쇠고기|소불고기|한우|우육|beef/u],
  ['fish', new RegExp(['생선', '어류', '동태', '코다리', '꽁치', '삼치', '장어', '병어', ...mealFish].join('|'), 'u')],
  ['seafood', new RegExp(['해물', '해산물', '꼬막', ...mealCrustaceans.filter(name=>name !== '게'), ...mealMollusks].join('|'), 'u')],
  ['duck', /오리고기|오리대파|오리불고기|훈제오리|duck/u],
  ['tofu', /두부|대두|tofu|soybean/u],
  ['egg', /달걀|계란|수란|에그|egg/u],
];

function mealMainFamily(food) {
  for (const label of [food.name, ...mealLabels(food.mainIngredients)].map(mealNormalize)) {
    const match = mealMainFamilies.find(([, pattern]) => pattern.test(label));
    if (match) return match[0];
  }
  return 'other';
}

export function composeMeal({ foods, areaId, preferences = {}, goal = 'balanced', conditions, usage = {}, recent = [], recentMains = [], adjacentMains = [], phase = 'post', sideLimit, omitSoup = false }) {
  if (!Array.isArray(foods) || !areaId) return null;
  if (!Object.hasOwn(mealGoalNotes, goal)) goal = 'balanced';
  const latest = Boolean(conditions);
  const intent = { ...mealConditionDefaults(goal), ...conditions };
  const groups = { rice: [], main: [], side: [], soup: [] }, seen = new Set();
  const familyPenalties = new Map();
  if (goal === 'balanced' && intent.protein === 'regular' && !mealLabels(intent.preferredIngredients).length) {
    const mains = new Map(foods.filter(food => food?.category === 'main').map(food => [food.id, food]));
    for (const [ids, points] of [[recentMains, 24], [adjacentMains, 18]]) {
      for (const id of ids) {
        const main = mains.get(id);
        if (!main) continue;
        const family = mealMainFamily(main);
        familyPenalties.set(family, (familyPenalties.get(family) ?? 0) + points);
      }
    }
  }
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
    const repeated = recentIds.filter(id => id === food.id).length + (food.category === 'main' && adjacentMains.includes(food.id) ? 2 : 0);
    const familyPenalty = food.category === 'main' && familyPenalties.size
      ? familyPenalties.get(mealMainFamily(food)) ?? 0 : 0;
    seen.add(food.id);
    const amounts = new Set(mealOfferTiers(food.category,goal,intent).map(tier => mealServing(food,tier)));
    for (const grams of amounts) {
      if (used + grams / food.servingGrams > food.stock + Number.EPSILON * food.stock) continue;
      const candidate = mealCandidateRank(food, grams, goal, intent, preferences, repeated, used, latest);
      candidate.points -= familyPenalty;
      groups[food.category].push(candidate);
    }
  }
  for (const candidates of Object.values(groups)) candidates.sort((a, b) => a.food.id.localeCompare(b.food.id));
  const budget = Number(preferences.budget) > 0 ? Number(preferences.budget) : Infinity;
  const fit = fraction => latest ? choice => mealObjectiveScore(choice, goal, intent, fraction) : undefined;
  const withRice = mealExtend([{ items: [], key: '', points: 0, price: 0, weight: 0 }], groups.rice, budget, 0, fit(.36));
  let choices = mealExtend(withRice, groups.main, budget, 0, fit(.75));
  if (latest && goal !== 'bulk' && intent.protein === 'high' && intent.portion === 'large') {
    choices = mealBeam([...choices, ...mealExtend(choices, groups.main, budget, -27)]);
  }
  const sideSize = intent.sidePortion ?? intent.portion;
  const maxSides = Math.min(sideLimit ?? 4, sideSize === 'small' ? 2 : sideSize === 'large' ? 4 : 3);
  const minSides = Math.min(2, maxSides);
  const completed = minSides ? [] : [...choices];
  for (let count = 1; count <= maxSides && choices.length; count++) {
    choices = mealExtend(choices, groups.side, budget, count > 2 ? 4 : 0, fit(count === 1 ? .85 : 1));
    if (count >= minSides) completed.push(...choices);
  }
  if (!omitSoup && goal === 'light') completed.push(...mealExtend(mealBeam([...completed], fit(.9)), groups.soup, budget, 4, fit(1)));
  const best = mealBeam(completed, fit(1))[0];
  if (!best) return null;
  const chosen = best.items;
  const reasons = [mealGoalNotes[goal], '해당 생활권의 시연 공급 품목과 예산을 확인했어요.'];
  if (chosen.some(item => item.liked)) reasons.push('좋아한다고 알려준 재료를 포함했어요.');
  return updateMealExclusions({ version: 3, goal, parts: chosen.map(mealPartSnapshot), reasons }, []);
}
