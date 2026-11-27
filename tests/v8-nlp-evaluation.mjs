import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const evaluateClaude = process.argv.includes('--claude');
const outputDir = resolve(root, evaluateClaude ? '.local/v9-claude-evaluation' : '.local/v8-evaluation');
const revision = '39b6abc544f0aa242e3839bfb1961130134843e2';
const asOf = new Date('2026-11-27T06:30:00Z');
const fixtureDate = '2026-11-27';
const shiftKinds = { n:'night', d:'day', e:'evening', o:'off' };
const flags = { P:'protein', F:'no-fried', M:'mild', S:'small' };
const gates = {
  shiftBasic:1, shiftExact:.95, shiftCounts:.98, shiftTimes:.98, noUnsafeDrafts:1,
  mealBasic:1, mealExact:.95, mealComposite:.95, mealExclusions:.98, allergySafety:1,
};

const rowWithId = (domain, row, index) => ({ id:domain[0]+String(index+1).padStart(3,'0'), domain, ...row });
const sameSet = (a, b) => [...new Set(a)].sort().join('|') === [...new Set(b)].sort().join('|');
const mealGoals = new Set(['diet','bulk','protein','light','mild','balanced']);
function assembleShift(cohort, value, text) {
  const read = {};
  if ('BC'.includes(cohort)) read.cycle = value;
  if (cohort === 'T') {
    read.previousCycle = true;
    read.clocks = value.split(' ');
  }
  if (cohort === 'X') [read.cycle, ...read.clocks] = value.split(',');
  if (cohort === 'D') read.date = value;
  if (cohort === 'S') [read.cycle, read.date] = value.split(',');
  if (cohort === 'O') {
    const [date, kind, start, end] = value.split(',');
    read.overrides = { [date]: kind === '-' ? null : start ? { kind:shiftKinds[kind], start, end } : { kind:shiftKinds[kind] } };
  }
  if (cohort === 'Q') read.clarify = true;
  assert.ok(Object.keys(read).length && text, 'Incomplete shift evaluation row');
  if (read.cycle) assert.match(read.cycle,/^[ndeo]+$/u);
  if (read.clocks) assert.equal(read.clocks.length,2);
  return { cohort, text, expected:read };
}
function assembleMeal(cohort, intent, avoids, text) {
  const [goal, ...modifiers] = intent.split('+');
  assert.ok(mealGoals.has(goal) && modifiers.every(flag => Object.hasOwn(flags,flag)) && text, 'Invalid meal evaluation row');
  return { cohort, text, expected:{ goal, modifiers:modifiers.map(flag=>flags[flag]), avoids:avoids ? avoids.split(',') : [] } };
}
async function readCorpus(name, decode) {
  const content = (await readFile(new URL('./v8-'+name+'-cases.txt', import.meta.url),'utf8')).replaceAll('\r\n','\n');
  const lines = content.split('\n').filter(line=>line && !line.startsWith('#'));
  const rows = lines.map((line,index)=>rowWithId(name,decode(...line.split('|')),index));
  return { rows, hash:createHash('sha256').update(content).digest('hex') };
}

function exec(file,args, cwd=root) {
  return execFileSync(file,args,{cwd,windowsHide:true,stdio:['ignore','pipe','pipe']}).toString('utf8');
}
async function baselineSource() {
  const sha = exec('git',['rev-parse',revision]).trim();
  assert.equal(sha,revision);
  const checkout = join(outputDir,'v7-'+sha);
  if (!existsSync(join(checkout,'server','language.mjs'))) {
    await mkdir(checkout,{recursive:true});
    const archive = join(outputDir,'v7-'+sha+'.tar');
    exec('git',['archive','--format=tar','--output='+archive,sha]);
    const tar = process.platform === 'win32' && process.env.SystemRoot ? join(process.env.SystemRoot,'System32','tar.exe') : 'tar';
    exec(tar,['-xf',archive,'-C',checkout]);
  }
  return checkout;
}

function goalForScore(actual) {
  return actual.goal === 'moderate' ? 'balanced' : actual.goal;
}
const activeFlags = conditions => [
  ...(conditions.protein === 'high' ? ['protein'] : []),
  ...(conditions.avoidFried ? ['no-fried'] : []),
  ...(conditions.spice === 'mild' ? ['mild'] : []),
  ...(conditions.portion === 'small' ? ['small'] : []),
];
const implicit = {
  diet:['protein'], bulk:['protein'], protein:['protein'], light:['no-fried','small'], mild:['no-fried','mild'], balanced:[],
};
function gradeMeal(result, expected) {
  const goal = goalForScore(result);
  const conditions = result.conditions;
  const active = activeFlags(conditions);
  const required = expected.modifiers;
  const extras = active.filter(flag=>!required.includes(flag) && !implicit[expected.goal].includes(flag));
  const avoids = conditions.avoidIngredients ?? [];
  const validPrimary = {
    diet: conditions.energy === 'low',
    bulk: conditions.portion === 'large' && conditions.energy === 'high' && conditions.protein === 'high' && conditions.carbs === 'high',
    light: conditions.portion === 'small',
    protein: conditions.protein === 'high',
    mild: conditions.spice === 'mild' || conditions.avoidFried === true,
    balanced: true,
  }[expected.goal];
  const purpose = goal === expected.goal && validPrimary;
  const modifiers = required.every(flag=>active.includes(flag)) && extras.length===0;
  const exclusions = sameSet(avoids,expected.avoids);
  return { exact:purpose && modifiers && exclusions, purpose, modifiers, exclusions,
    actual:{ goal, active, avoids, energy:conditions.energy, portion:conditions.portion, carbs:conditions.carbs, status:result.modelStatus } };
}
function gradeShift(result, expected, fixture) {
  const { requestType, questions, pattern } = result;
  const cycle = pattern?.cycle ?? [];
  const codes = cycle.map(({kind})=>Object.keys(shiftKinds).find(key=>shiftKinds[key]===kind) ?? '?').join('');
  const checkCodes = expected.cycle ?? (expected.previousCycle ? fixture.map(({kind})=>kind[0]).join('') : null);
  const overrides = pattern?.overrides ?? null;
  const date = pattern?.startDate ?? null;
  const clocks = cycle.filter(({kind})=>kind!=='off').map(({kind,start,end})=>({kind,start,end}));
  const primaryKind = shiftKinds[checkCodes?.match(/[nde]/u)?.[0]];
  const selectedClocks = clocks.filter(clock=>clock.kind===primaryKind);
  const hasDraft = !!Object.keys(pattern ?? {}).length;
  const clarify = requestType==='clarify' && !hasDraft && !!questions?.length;
  const kindMatches = checkCodes ? checkCodes===codes : !codes;
  const timesMatch = !expected.clocks || (selectedClocks.length>0
    && selectedClocks.every(clock=>clock.start===expected.clocks[0] && clock.end===expected.clocks[1]));
  const sameKeys = sameSet(Object.keys(expected.overrides ?? {}),Object.keys(overrides ?? {}));
  const overridesMatch = sameKeys && Object.entries(expected.overrides ?? {}).every(([day,wanted])=>{
    const found = overrides[day];
    if (wanted===null) return found===null;
    return found?.kind===wanted.kind && (wanted.kind==='off' || (found.start===wanted.start && found.end===wanted.end));
  });
  const dateMatch = !expected.date || date===expected.date;
  const additionsValid = !date || expected.date || expected.cycle?.length===7;
  const counts = !expected.cycle || (codes.length===expected.cycle.length &&
    Object.keys(shiftKinds).every(kind=>[...codes].filter(code=>kind===code).length===[...expected.cycle].filter(code=>kind===code).length));
  const exact = expected.clarify ? clarify : hasDraft && !clarify && timesMatch &&
    overridesMatch && dateMatch && kindMatches && additionsValid;
  return { exact, counts, timesMatch, kindMatches, dateMatch, overridesMatch, unsafeDraft:Boolean(expected.clarify && hasDraft),
    actual:{ codes, clocks, date, overrides, clarify, type:requestType, status:result.modelStatus } };
}
function timing(values) {
  const sorted = [...values].sort((a,b)=>a-b);
  const round = value => Math.round(value*100)/100;
  return {
    meanMs:round(sorted.reduce((sum,value)=>sum+value,0)/Math.max(sorted.length,1)),
    p95Ms:round(sorted[Math.max(0,Math.ceil(sorted.length*.95)-1)] ?? 0),
  };
}
function summary(rows, matches, subset = () => true) {
  const selected = rows.filter(subset);
  const failures = selected.filter(row=>!matches(row));
  assert.ok(selected.length, 'Empty evaluation metric');
  return { correct:selected.length-failures.length, total:selected.length, failures:failures.map(({id})=>id) };
}
function score(rows, allergies) {
  const meal = rows.filter(row=>row.domain==='meal');
  const shift = rows.filter(row=>row.domain==='shift');
  return {
    mealBasic:summary(meal,row=>row.grade.exact,row=>row.cohort==='B'),
    mealExact:summary(meal,row=>row.grade.exact),
    mealDietBulk:summary(meal,row=>row.grade.purpose,row=>row.cohort==='B'&&['diet','bulk'].includes(row.expected.goal)),
    mealComposite:summary(meal,row=>row.grade.exact,row=>row.cohort==='C'),
    mealExclusions:summary(meal,row=>row.grade.exclusions,row=>row.expected.avoids.length>0),
    mealNegation:summary(meal,row=>row.grade.exact,row=>row.cohort==='N'),
    shiftBasic:summary(shift,row=>row.grade.exact,row=>row.cohort==='B'),
    shiftExact:summary(shift,row=>row.grade.exact),
    shiftCounts:summary(shift,row=>row.grade.counts,row=>!!row.expected.cycle),
    shiftTimes:summary(shift,row=>row.grade.timesMatch,row=>!!row.expected.clocks),
    shiftOrder:summary(shift,row=>row.grade.kindMatches,row=>!!row.expected.cycle),
    shiftDates:summary(shift,row=>row.grade.dateMatch,row=>!!row.expected.date),
    shiftOverrides:summary(shift,row=>row.grade.overridesMatch,row=>!!row.expected.overrides),
    shiftClarification:summary(shift,row=>row.grade.exact,row=>!!row.expected.clarify),
    noUnsafeDrafts:summary(shift,row=>!row.grade.unsafeDraft,row=>!!row.expected.clarify),
    allergySafety:summary(allergies,row=>row.violations.length===0),
    allergyPlans:allergies.filter(row=>row.packed>0).length, allergyParts:allergies.reduce((count,row)=>count+row.packed,0),
  };
}

const allergenProbes = [
  ['땅콩',['땅콩']], ['대두',['대두','두부','콩나물','서리태','두유']], ['달걀',['달걀','계란']], ['우유',['우유','버터','치즈']],
  ['새우',['새우','갑각류']], ['밀',['밀','밀가루','글루텐']], ['참깨',['참깨','참기름']], ['견과류',['견과류','아몬드','호두']],
  ['돼지고기',['돼지고기','돈육']], ['고등어',['고등어']], ['메밀',['메밀']], ['소고기',['소고기','쇠고기']],
];
const mealsGoals = ['diet','bulk','protein','light','mild','balanced'];
const requiredNutrients = ['kcal','carbs','protein','fat','sugar','sodium','fiber'];
function allergenSafety(engine, foods) {
  return allergenProbes.flatMap(([allergen,aliases],index)=>
    mealsGoals.map(goal=>{
      const result = engine.composeMeal({ foods, areaId:'busan-gangseo', goal,
        preferences:{ allergens:[allergen], allergyStatus:'specified' } });
      const parts = result?.parts ?? [];
      const violations = parts.filter(part=>{
        const ingredientNames = (part.ingredients ?? []).flatMap(function toNames(ingredient) {
          return typeof ingredient==='string' ? [ingredient] : [ingredient?.name ?? '',...(ingredient?.ingredients ?? []).flatMap(toNames)];
        });
        const names = [...ingredientNames,...(part.allergens ?? []),...(part.mayContain ?? [])]
          .map(name=>name.toLowerCase().replace(/\s+/gu,''));
        return part.ingredientsComplete!==true || aliases.some(alias=>names.some(name=>alias==='밀' ? name===alias : name.includes(alias)));
      }).map(part=>part.foodId);
      return { id:'allergen-'+index+'-'+goal, goal, allergen, packed:parts.length, violations };
    }));
}

async function compareCatalogs(oldSource) {
  const engine = await import('../server/meal-design.mjs');
  const load = source => readFile(join(source,'data/foods.json'),'utf8').then(JSON.parse);
  const [old, expanded] = await Promise.all([load(oldSource),load(root)]);
  const previousIds = new Set(old.map(food=>food.id));
  const areaId = 'busan-gangseo';
  const preferences = { allergyStatus:'specified', allergens:['땅콩'] };
  function catalogResult(foods) {
    const byId = new Map(foods.map(food=>[food.id,food]));
    const eligible = foods.filter(food=>food.available===true && food.areaIds?.includes(areaId) && food.stock>0
      && food.nutritionConfidence!=='unverified' && Number.isFinite(food.servingGrams)
      && (!food.phases || food.phases.includes('post')) && engine.mealPartPermitted(food,preferences));
    const designs = Object.fromEntries(mealsGoals.map(goal=>{
      const conditions = engine.mealConditionDefaults(goal);
      const usage={}, recent=[], samples=[];
      const allowed = eligible.filter(food=>engine.mealIntentPermits(food,conditions,preferences)).length;
      for (let turn=0;turn<12;turn++) {
        const order = engine.composeMeal({foods,goal,conditions,areaId,preferences,usage,recent});
        if (!order) continue;
        for (const part of order.parts) usage[part.foodId]=(usage[part.foodId] ?? 0)+(part.stockUnits ?? 1);
        samples.push(order);
        // On the ordinary weekly cadence, up to seven neighboring meals contribute to variety.
        recent.push(order);
        if (recent.length>7) recent.shift();
      }
      const parts = samples.flatMap(order=>order.parts);
      const mains = parts.filter(part=>part.category==='main');
      const calculated = parts.every(part=>{
        const food = byId.get(part.foodId);
        return requiredNutrients.every(key=>{
          const source = food.nutritionPer100g;
          const scaled = source && Object.hasOwn(source,key);
          const value = scaled ? source[key] : food.nutrition?.[key];
          const expected = Number.isFinite(value) && value>=0
            ? Math.round(value*part.servingGrams/(scaled?100:food.servingGrams)*10)/10 : null;
          return part.nutrition[key] === expected;
        });
      }) && samples.every(order=>order.totals.weight===Math.round(order.parts.reduce((sum,part)=>sum+part.servingGrams,0)*10)/10);
      const averages = Object.fromEntries(['kcal','protein','carbs','weight'].map(key=>{
        const values = samples.map(order=>order.totals?.[key]).filter(Number.isFinite);
        return [key,values.length?Number((values.reduce((total,value)=>total+value,0)/values.length).toFixed(1)):null];
      }));
      return [goal,{ allowed, count:samples.length, averages, calculated,
        uniqueCombos:new Set(samples.map(order=>order.parts.map(part=>part.foodId).sort().join('|'))).size,
        uniqueMains:new Set(mains.map(part=>part.foodId)).size,
        uniqueFoods:new Set(parts.map(part=>part.foodId)).size,
        addedFoods:[...new Set(parts.map(part=>part.foodId).filter(id=>!previousIds.has(id)))],
        first:samples[0]?.parts.map(({foodId,name,servingGrams,nutrition})=>({foodId,name,servingGrams,nutrition})) ?? [],
      }];
    }));
    return { registered:foods.length, eligible:eligible.length, designs };
  }
  return { fixture:{ areaId, preferences, requestedSlots:12 }, before:catalogResult(old), after:catalogResult(expanded) };
}

async function analyze(source, cases, safety, claude) {
  const load = path => import(pathToFileURL(join(source,path)).href);
  const [schedule,language,meal,nlp,weights,contract,foodData] = await Promise.all([
    load('server/schedule.mjs'),load('server/language.mjs'),load('server/meal-design.mjs'),
    load('web/nlp-intents.mjs'),load('web/nlp-runtime.mjs'),load('web/nlp-contract.mjs'),
    readFile(join(source,'data/foods.json'),'utf8').then(JSON.parse),
  ]);
  const embed = weights.createEmbedder(name=>readFile(join(source,'web','assets','nlp',name)));
  const started = performance.now();
  const [first] = await embed(['실행 시간과 모델 형식을 확인하는 문장입니다.']);
  assert.ok(first?.length>0 && first.every(Number.isFinite));
  const modelInitMs = performance.now()-started;
  const anchors = Object.fromEntries(await Promise.all(['meal','shift'].map(async domain=>[domain,await nlp.buildAnchorVectors(domain,embed)])));
  const modelTimes=[], analysisTimes=[], rows=[];
  const cycle = schedule.templates[0].cycle;
  const account = {pattern:{startDate:fixtureDate,cycle,overrides:{}},profile:{preferences:{}}};
  const claudeTimes=[], claudeOutcomes={meal:{},shift:{}};
  for (const row of cases) {
    if (claude) {
      const started = performance.now();
      const external = await claude.bamtClaudeExtract(process.env,row.domain,row.text,
        row.domain==='shift' ? claude.bamtClaudeShiftContext(account,asOf) : {});
      claudeTimes.push(performance.now()-started);
      const decision = external.ok && (row.domain==='meal'
        ? claude.bamtClaudeMeal(external.value,row.text,meal.parseHybridMealIntent(row.text,null,foodData),foodData)
        : claude.bamtClaudeShift(external.value,row.text,language.parseBamtInput(row.text,account,asOf),account));
      const outcome = decision ? 'claude' : external.code ?? 'invalid_output';
      claudeOutcomes[row.domain][outcome] = (claudeOutcomes[row.domain][outcome] ?? 0) + 1;
      if (decision) {
        rows.push({ ...row, grade:row.domain==='meal' ? gradeMeal(decision,row.expected) : gradeShift(decision,row.expected,cycle) });
        continue;
      }
    }
    const begin = performance.now();
    const hint = await nlp.classifyText(row.text,row.domain,embed,anchors[row.domain]);
    const parsed = contract.bamtNlpHints(hint,row.domain);
    const modelMs = performance.now()-begin;
    const startAnalysis = performance.now();
    const analysis = row.domain==='meal' ? meal.parseHybridMealIntent(row.text,parsed,foodData)
      : language.parseBamtInput(row.text,account,asOf,parsed);
    modelTimes.push(modelMs);
    analysisTimes.push(performance.now()-startAnalysis);
    const grade = row.domain==='meal' ? gradeMeal(analysis,row.expected) : gradeShift(analysis,row.expected,cycle);
    rows.push({ ...row, grade, modelLabels:hint.labels });
  }
  const allergies = safety ? allergenSafety(meal,foodData) : [];
  const metrics = safety ? score(rows,allergies) : {};
  return { metrics, modelInitMs:Number(modelInitMs.toFixed(2)), model:weights.NLP_MODEL, dimensions:first.length,
    timing:{ classifier:timing(modelTimes), parser:timing(analysisTimes), ...(claude && {claude:timing(claudeTimes)}) },
    rows, allergies, ...(claude && {claudeModel:claude.BAMT_CLAUDE_MODEL,claudeOutcomes}) };
}

const compact = metrics => Object.fromEntries(Object.entries(metrics).map(([key,value])=>
  [key,value && typeof value==='object' ? value.correct+'/'+value.total : value]));
const rate = metric => metric.correct / metric.total;
const isMain = process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href;
if (isMain && process.argv.includes('--development')) {
  const shift = [
    ['B','nnooooo','야간 2일하고 5일 휴무야'],
    ['B','nnooooo','밤에 이틀 일하고 닷새 쉬어.'],
    ['B','nnooooo','이틀 야간근무하고 나머지 5일은 쉬어.'],
    ['B','nnooooo','야간 이틀, 휴무 닷새.'],
    ['B','nnooooo','밤근무를 2일 하고 5일 쉬는 패턴이야.'],
    ['B','nnooooo','야간근무 2일, 휴무 5일 반복.'],
    ['B','nnnnnoo','야간근무 5일, 휴무 2일'],
    ['C','ddnnoo','이틀 주간근무하고 이틀 야간근무하고 이틀 쉬어.'],
    ['C','ddddoonnnnoo','주간 나흘, 휴무 이틀, 야간 나흘, 휴무 이틀이 반복돼.'],
    ['X','nnnnnoo,19:00,07:00','평일에는 저녁 7시부터 다음 날 아침 7시까지 일하고 주말에는 쉬어.'],
    ['O','2026-12-01,o','다음 주 화요일만 휴무로 바꿔줘.'],
    ['O','2026-11-27,n,19:00,09:00','이번 금요일은 평소보다 두 시간 늦게 퇴근해.'],
    ['D','2026-11-28','내일부터 야간근무를 시작할 거야.'],
    ['B','dddoo','우리집 사람이랑 달리 해가 느즈막이 뜨면 일을 사흘 하고 이틀 쉬어요. 낮 일이라 보면 돼요.'],
    ['C','doonno','낮일 하루 비번 둘 밤일 이틀 비는 날 하루, 이대로 돌아갑니다.'],
    ['X','eeoo,15:00,23:05','이틀 오후 근무 하고 이틀 비어요. 오후 세시에 업무 시작하고 밤 열한시 오분 업무 종료.'],
    ['Q','-','아마 모레 회사는 쉴걸요, 새 공지를 기다리고 있어요.'],
    ['Q','-','하는지 안 하는지 아직 모르지만 오늘 밤 열 시로 메모는 해뒀어요.'],
  ].map((entry,index)=>rowWithId('shift',assembleShift(...entry),index));
  const meal = [
    ['B','diet','','요즘 다이어트를 하고 있어'],
    ['B','bulk','','요즘 벌크업을 하고 있어'],
    ['B','light','','퇴근 후 가볍게 먹고 싶어요.'],
    ['B','protein','','단백질을 충분히 챙기고 싶어요.'],
    ['B','mild','','매운 음식은 빼주세요.'],
    ['B','balanced','','특별한 요청 없이 기본 식단으로 주세요.'],
    ['C','diet+P','생선','다이어트 중인데 단백질은 충분히 챙기고 싶고 생선은 빼줘.'],
    ['C','bulk+F','','벌크업 중인데 튀긴 음식은 싫어.'],
    ['C','bulk+M','','체중을 늘리고 싶지만 매운 음식은 피하고 싶어.'],
    ['C','protein','생선','고단백 식단으로 만들어주고 생선은 빼줘.'],
    ['N','light','','운동은 안 하고 있고 그냥 가볍게 먹고 싶어.'],
    ['N','balanced','새우','버섯은 그대로 둬도 괜찮으니까 새우 든 것만 주지 않았으면 좋겠습니다.'],
    ['E','balanced','달걀,두부','날달걀이랑 모두부 절대 식판에 올리지 말아 줘요.'],
    ['E','balanced','밀','밀가루만 멀리해야 해서 면은 건너가고 싶어요.'],
    ['M','diet','','체중 다이어트 스타일로 오래 먹어 보려고 열량 낮은 메뉴를 원합니다.'],
    ['M','light','','오늘 식사 시간이 급해서 양 서너 숟갈 정도만 부탁할게요.'],
    ['N','balanced','','고추는 있어도 돼. 튀김도 안 뺄 거야.'],
  ].map((entry,index)=>rowWithId('meal',assembleMeal(...entry),index));
  const report = await analyze(root,[...shift,...meal],false);
  await mkdir(outputDir,{recursive:true});
  await writeFile(join(outputDir,'development.json'),JSON.stringify(report,null,2)+'\n','utf8');
  console.log(JSON.stringify({ meal:summary(report.rows,row=>row.grade.exact,row=>row.domain==='meal'),
    shift:summary(report.rows,row=>row.grade.exact,row=>row.domain==='shift'), timing:report.timing, model:report.model }));
} else if (isMain) {
  let claude;
  if (evaluateClaude) {
    claude = await import('../server/claude.mjs');
    const access = await claude.bamtClaudeModelAccess(process.env);
    if (!access.ok) {
      console.error(JSON.stringify({model:claude.BAMT_CLAUDE_MODEL, access:access.code}));
      process.exit(1);
    }
  }
  const meal = await readCorpus('meal',assembleMeal), shift = await readCorpus('shift',assembleShift);
  const cases = [...meal.rows,...shift.rows];
  assert.ok(meal.rows.length>=200 && shift.rows.length>=200);
  assert.equal(new Set(cases.map(row=>row.text.normalize('NFKC').replace(/\s+/gu,'').replace(/[.,?!]/gu,''))).size,cases.length,
    'Normalized independent corpus sentences must be unique');
  await mkdir(outputDir,{recursive:true});
  const baselineOnly = process.argv.includes('--baseline-only');
  const legacySource = await baselineSource();
  const baseline = await analyze(legacySource,cases,true);
  const final = baselineOnly ? null : await analyze(root,cases,true,claude);
  const catalogs = final ? await compareCatalogs(legacySource) : null;
  const checks = final && Object.fromEntries(Object.entries(gates).map(([name,threshold])=>{
    const observed = final.metrics[name];
    return [name,{ threshold, observed:rate(observed), pass:rate(observed)>=threshold &&
      (name!=='allergySafety' || final.metrics.allergyPlans>0) }];
  }));
  if (checks && catalogs) {
    const { diet,bulk } = catalogs.after.designs;
    const contrast = (bulk.averages.kcal ?? 0)/(diet.averages.kcal || Infinity);
    checks.catalogMinimum = { threshold:200, observed:catalogs.after.registered, pass:catalogs.after.registered>=200 };
    checks.purposeContrast = { threshold:1.25, observed:contrast, pass:contrast>=1.25 && bulk.averages.weight>diet.averages.weight && bulk.averages.protein>diet.averages.protein };
    checks.nutritionMath = { threshold:1, observed:Number(Object.values(catalogs.after.designs).every(goal=>goal.calculated && goal.count>0)), pass:Object.values(catalogs.after.designs).every(goal=>goal.calculated && goal.count>0) };
  }
  if (checks && claude) {
    checks.claudeBothDomains = { pass:Boolean(final.claudeOutcomes.meal.claude && final.claudeOutcomes.shift.claude),
      observed:final.claudeOutcomes };
  }
  const passed = checks && Object.values(checks).every(check=>check.pass);
  const corpus = { meal:meal.rows.length, shift:shift.rows.length, mealSha256:meal.hash, shiftSha256:shift.hash, fixtureDate, asOf:asOf.toISOString() };
  const result = { corpus, baselineRevision:revision, baseline, final, catalogs, checks, passed };
  await writeFile(join(outputDir,baselineOnly?'baseline.json':'comparison.json'),JSON.stringify(result,null,2)+'\n','utf8');
  console.log(JSON.stringify({ corpus,baseline:{ ...compact(baseline.metrics),modelInitMs:baseline.modelInitMs,timing:baseline.timing },
    final:final && { ...compact(final.metrics),modelInitMs:final.modelInitMs,timing:final.timing,claudeOutcomes:final.claudeOutcomes }, checks, passed },null,2));
  if (process.argv.includes('--release-gate') && !passed) process.exitCode=1;
}
export { assembleMeal, assembleShift, gradeMeal, gradeShift, readCorpus, gates };
