import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseBamtInput } from '../server/language.mjs';
import { composeMeal, mealConditionDefaults, mealIntentPermits, mealPackCapacity, mealPartPermitted, parseHybridMealIntent, updateMealExclusions } from '../server/meal-design.mjs';
import { assignModularOrders } from '../server/meal-orders.mjs';
import { generateSchedule, simulateDispatch } from '../server/schedule.mjs';

const foodData = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url), 'utf8'));
const { areas } = JSON.parse(readFileSync(new URL('../data/regions.json', import.meta.url), 'utf8'));
const area = areas.find(item => item.id === 'busan-gangseo');
const today = '2026-12-31';
const now = '2026-12-31T02:00:00Z';
const night = { kind:'night', start:'23:10', end:'08:00' };
const account = {
  pattern:{ startDate:today, cycle:[night,{ kind:'off' }], overrides:{} },
  profile:{ preferences:{} },
};

test('QA-DOM-01 rejects an old meal snapshot that contains a newly registered allergen', () => {
  const allergies = { allergyStatus:'specified', allergens:['땅콩'] };
  const original = composeMeal({ foods:foodData, areaId:area.id, preferences:allergies });
  assert.ok(original);
  const oldDesign = { ...original, planRevision:1, parts:original.parts.map((part,index) => index
    ? part : { ...part, ingredients:[...part.ingredients, '땅콩'], allergens:['땅콩'] }) };
  const slot = { id:'2027-01-01-post', phase:'post', receiveAt:'2027-01-02T00:00:00Z',
    cutoffAt:'2027-01-01T16:00:00Z', status:'planned' };
  const options = { profile:{ areaId:area.id, preferences:allergies, mealDesign:{ revision:1, goal:'balanced' } },
    orders:[{ ...slot, design:oldDesign }] };
  const [row] = assignModularOrders([{ deliveries:[slot] }],options,{ foods:foodData },false,Date.parse(now));
  const newMeal = row.deliveries[0].design;
  assert.ok(newMeal);
  assert.notEqual(newMeal,oldDesign);
  assert.ok(newMeal.parts.every(part=>mealPartPermitted(part,allergies)));
});

test('QA-DOM-02 denies declared fish and crab alternatives even without a category allergen tag', () => {
  const label = ingredient => ({ name:ingredient, ingredients:[ingredient], ingredientsComplete:true, allergens:[] });
  for (const ingredient of ['갈치', '임연수', '조기']) {
    assert.equal(mealPartPermitted(label(ingredient),{ allergens:['생선'] }),false,ingredient);
  }
  for (const ingredient of ['꽃게', '참게', '게맛살']) {
    assert.equal(mealPartPermitted(label(ingredient),{ allergens:['게'] }),false,ingredient);
  }
  for (const ingredient of ['갑각류', '연체류', '낙지']) {
    assert.equal(mealPartPermitted(label(ingredient),{ allergens:['해산물'] }),false,ingredient);
  }
});

test('QA-DOM-03 sets date exceptions relative to the KST year and month', () => {
  for (const [text, expected] of [['다음 달 2일은 쉬어요', '2027-01-02'], ['다음 해 1월 3일 휴무', '2027-01-03'],
    ['내년 1월 4일 휴무', '2027-01-04'], ['이번 달 31일 비번', '2026-12-31'], ['2028년 2월 29일은 휴무', '2028-02-29']]) {
    const parsed = parseBamtInput(text,account,now);
    assert.deepEqual(parsed.pattern.overrides,{ [expected]:{ kind:'off' } },text);
  }
  const invalid = parseBamtInput('다음 해 2월 29일은 휴무',account,now);
  assert.equal(invalid.requestType,'clarify');
  assert.deepEqual(invalid.pattern,{});
});

test('QA-DOM-04 does not combine negated and replacement cycles', () => {
  const draft = parseBamtInput('야간 5일 휴무 2일 아니고 주간 5일 휴무 2일',account,now);
  assert.equal(draft.requestType,'clarify');
  assert.deepEqual(draft.pattern,{});
});

test('QA-DOM-05 explicit daily shift replaces the prior off cycle', () => {
  const draft = parseBamtInput('매일 야간근무 오후 11시 59분 출근 다음 날 오전 12시 1분 퇴근',account,now);
  assert.deepEqual(draft.questions,[]);
  assert.deepEqual(draft.pattern.cycle,[{ kind:'night', start:'23:59', end:'00:01' }]);
});

test('QA-DOM-06 negative statements about an allergy do not exclude that food', () => {
  assert.deepEqual(parseHybridMealIntent('생선은 빼고 소고기는 알레르기가 전혀 없어요',[],foodData).conditions.avoidIngredients,['생선']);
  assert.deepEqual(parseHybridMealIntent('생선은 빼고 생선은 알레르기가 없어요',[],foodData).conditions.avoidIngredients,['생선']);
  assert.deepEqual(parseHybridMealIntent('소고기는 알레르기가 있어요',[],foodData).conditions.avoidIngredients,['소고기']);
});

test('QA-DOM-07 evening receivers can choose the exact post-shift interval regardless of old sleep preferences', () => {
  const request = {
    pattern:{ startDate:'2027-01-01', cycle:[{ kind:'evening', start:'15:00', end:'23:10' }] },
    profile:{ mode:'home', receiptSchedule:{mode:'linked',postOffsetMinutes:20} }, area, plan:{ phases:['post'] },
    fromDate:'2027-01-01', days:1, now,
  };
  const [row] = generateSchedule(request);
  assert.equal(row.deliveries[0].receiveAt,'2027-01-01T14:30:00.000Z');
  assert.equal(row.deliveries[0].lateSimulation,true);
  assert.deepEqual(generateSchedule({...request,profile:{...request.profile,commuteMinutes:123,sleepAt:'08:00'}}),[row]);
});

const minutes = value => Number(value.slice(0,2))*60 + Number(value.slice(3,5));
const kstMs = (date,time='00:00') => Date.parse(date+'T'+time+':00+09:00');
const isoDate = timestamp => new Date(timestamp).toISOString().slice(0,10);
const dayMs = 86_400_000;
const minuteMs = 60_000;
const rng = initial => {
  let state=initial;
  return max => {
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return Math.floor(state/2**32*max);
  };
};
const clock = n => [Math.floor(n/60), n%60].map(value=>String(value).padStart(2,'0')).join(':');
const clockAt = iso => new Date(Date.parse(iso)+9*60*minuteMs).toISOString().slice(11,16);
const inWindow = (time,window) => {
  if (!window) return false;
  const value=minutes(time), start=minutes(window.start), finish=minutes(window.end);
  return finish>start ? start<=value && value<finish : start>finish && (value>=start || value<finish);
};
const product = axes => axes.reduce((rows,levels)=>rows.flatMap(row=>levels.map(level=>[...row,level])),[[]]);

test('QA-DOM-08 exhausts 11,520 shift, clock, phase, receipt, interval and date combinations', t => {
  const dates=['2026-11-30','2026-12-31','2027-01-01','2027-02-28','2028-02-28','2028-02-29','2028-12-31','2029-01-01'];
  const clocks=[['00:00','09:00'],['00:01','08:00'],['09:00','18:00'],['12:00','23:10'],['18:00','06:00'],
    ['22:00','00:01'],['23:10','08:00'],['23:59','00:00'],['23:59','23:58'],['15:00','23:10']];
  const modes=[
    { label:'home', mode:'home', area },
    { label:'pickup', mode:'pickup', area, pickupId:area.pickups[0].id },
    { label:'outside', mode:'home', area:areas.find(candidate=>candidate.eligible===false) },
  ];
  let cases=0, planned=0, late=0;
  for (const [date,[startClock,endClock],kind,phases,receipt,postOffsetMinutes] of product(
    [dates,clocks,['day','evening','night','off'],[['pre'],['post'],['pre','post']],modes,[0,20,60,180]]
  )) {
    const label=[date,startClock,endClock,kind,phases.join('+'),receipt.label,postOffsetMinutes].join('/');
    const shift=kind==='off'?{kind}:{kind,start:startClock,end:endClock};
    const start=kstMs(date,startClock);
    const finish=kstMs(date,endClock)+(endClock<startClock?dayMs:0);
    const offDate=isoDate(Date.parse(date+'T00:00Z')+dayMs);
    const input={ pattern:{startDate:date,cycle:[shift,{ kind:'off' }]}, area:receipt.area,
      profile:{mode:receipt.mode,pickupId:receipt.pickupId,receiptSchedule:{mode:'linked',postOffsetMinutes}},
      plan:{phases}, days:2, fromDate:date, now:start-2*dayMs };
    cases++;
    const observed=generateSchedule(input);
    assert.deepEqual(generateSchedule(input),observed,label);
    const [row,offDay]=observed;
    assert.equal(row.kind,kind,label);assert.equal(row.workDate,date,label);
    assert.deepEqual(offDay,{workDate:offDate,kind:'off',startAt:null,endAt:null,deliveries:[],
      receivingIssue:{code:'day_off',message:'근무 연동 일정의 휴무일이에요.'}},label);
    assert.equal(row.startAt,kind==='off'?null:new Date(start).toISOString(),label);
    assert.equal(row.endAt,kind==='off'?null:new Date(finish).toISOString(),label);
    const eligiblePhases=kind==='off'?[]:phases;
    assert.deepEqual(row.deliveries.map(delivery=>delivery.phase),eligiblePhases,label);
    assert.equal(new Set(row.deliveries.map(delivery=>delivery.id)).size,row.deliveries.length,label);
    for (const order of row.deliveries) {
      assert.equal(order.id,date+'-'+order.phase,label);
      const expected = order.phase==='pre' ? start-40*minuteMs : finish+postOffsetMinutes*minuteMs;
      const clock = clockAt(new Date(expected).toISOString());
      assert.equal(Date.parse(order.requestedAt),expected,label);
      const place=receipt.mode==='pickup'?receipt.area.pickups[0]:receipt.area;
      const operational=[place.window, place.preWindow];
      const simulation=receipt.label==='home' && receipt.area.windowPolicy==='simulation' && inWindow(clock,receipt.area.lateWindow);
      const accepted=receipt.label!=='outside' && (operational.some(window=>inWindow(clock,window)) || simulation);
      assert.equal(Boolean(order.receiveAt),Boolean(accepted),label);
      if(!order.receiveAt) {
        assert.equal(order.status,'unavailable',label);
        assert.equal(order.cutoffAt,null,label);
        continue;
      }
      planned++;
      const timestamp=Date.parse(order.receiveAt);
      assert.equal(order.status,'planned',label);
      assert.equal(Date.parse(order.cutoffAt),timestamp-480*minuteMs,label);
      assert.notEqual(receipt.label,'outside',label);
      assert.equal(timestamp,expected,label);
      if (order.lateSimulation) {
        late++;
        assert.equal(receipt.label,'home',label);
        assert.equal(receipt.area.windowPolicy,'simulation',label);
        assert.ok(inWindow(clockAt(order.receiveAt),receipt.area.lateWindow),label);
      } else assert.ok(operational.some(window=>inWindow(clock,window)),label);
    }
  }
  assert.equal(cases,11520);
  assert.ok(planned>0 && late>0);
  t.diagnostic(JSON.stringify({cases,planned,late,fullFactorial:'8×10×4×3×3×4'}));
});

test('QA-DOM-09 seeded shift and route properties exercise 1,024 irregular cases', t => {
  const seed=391012121;
  const pick=rng(seed), kinds=['day','evening','night','off'];
  for (let index=0; index<512; index++) {
    const startDate=isoDate(Date.UTC(2026+pick(4),0,1+pick(365)));
    const days=2+pick(28), cycle=[];
    const length=1+pick(16);
    for(let c=0;c<length;c++){
      const kind=kinds[pick(kinds.length)];
      const start=pick(1440),end=(start+1+pick(1439))%1440;
      cycle.push(kind==='off'?{kind}:{kind,start:clock(start),end:clock(end)});
    }
    const indexOfOverride=pick(days);
    const overrideDate=isoDate(Date.parse(startDate+'T00:00Z')+indexOfOverride*dayMs);
    const pattern={startDate,cycle,overrides:{[overrideDate]:{kind:'off'}}};
    const actual=generateSchedule({pattern,profile:{mode:'home',receiptSchedule:{mode:'linked',postOffsetMinutes:pick(210)}},area,plan:{phases:['post','pre']},
      days,now:kstMs(startDate)-dayMs,fromDate:startDate});
    assert.equal(actual.length,days,'shift '+index);
    actual.forEach((row,i)=>{
      const expectedDate=isoDate(Date.parse(startDate+'T00:00Z')+i*dayMs);
      const expectedShift=i===indexOfOverride?{kind:'off'}:cycle[i%length];
      assert.equal(row.workDate,expectedDate,'shift '+index);
      assert.equal(row.kind,expectedShift.kind,'shift '+index);
      if(row.kind==='off')assert.deepEqual(row.deliveries,[],'shift '+index);
      else {
        const duration=Date.parse(row.endAt)-Date.parse(row.startAt);
        assert.ok(duration>0&&duration<dayMs,'shift '+index);
        assert.equal(clockAt(row.startAt),expectedShift.start,'shift '+index);
        assert.equal(clockAt(row.endAt),expectedShift.end,'shift '+index);
      }
    });

    const origin=[35.11,128.88];
    const orders=Array.from({length:1+pick(9)},(_,i)=>({
      id:'order-'+i,coordinate:[origin[0]+(pick(100)-50)/2000,origin[1]+(pick(100)-50)/2000],
      receiveAt:new Date(kstMs(startDate,'18:00')+pick(100)*minuteMs).toISOString()
    }));
    const options={origin,orders,speedKph:20+pick(31)};
    const route=simulateDispatch(options);
    assert.deepEqual(simulateDispatch({...options,orders:[...orders].reverse()}),route,'dispatch '+index);
    assert.deepEqual(route.clusters.flatMap(cluster=>cluster.orderIds).sort(),
      orders.map(order=>order.id).sort(),'dispatch '+index);
    assert.ok(route.consolidatedKm>=0&&route.consolidatedKm<=route.individualKm+0.01,'dispatch '+index);
    assert.ok(route.reductionPercent>=0&&route.reductionPercent<=100,'dispatch '+index);
  }
  for(const badDate of ['2026-02-29','2028-02-30','2026-00-01','2026-13-01','2026-01-00','2026-12-32','',null]){
    assert.throws(()=>generateSchedule({pattern:{startDate:badDate,cycle:[night]},profile:{},area,fromDate:today,days:1,now}),RangeError);
  }
  t.diagnostic(JSON.stringify({seed,shiftCases:512,dispatchCases:512,invalidDates:8}));
});

const aliasGroups={
  생선:['생선','어류','고등어','갈치','임연수','조기','연어','멸치','황태','명태','가자미','대구'],
  갑각류:['갑각류','새우','게','꽃게'],
  조개류:['조개류','연체류','낙지','문어','주꾸미','오징어','굴'],
  육류:['육류','닭고기','쇠고기','소고기','돼지고기'],
  난류:['난류','달걀','계란'],
  계란:['난류','달걀','계란'],
  대두:['대두','두부','콩'],
};
aliasGroups.해산물=[...aliasGroups.생선,...aliasGroups.갑각류,...aliasGroups.조개류,'해산물'];
const declaredAllergens=food=>[...food.allergens,...(food.mayContain??[])];
const expectedRisk=(food,exclusion)=>food.ingredientsComplete!==true ||
  declaredAllergens(food).some(value=>value===exclusion || aliasGroups[exclusion]?.includes(value));

test('QA-DOM-10 independently screens declared allergy labels and unknown ingredients for all 241 catalog foods',t=>{
  assert.equal(foodData.length,241);
  assert.equal(new Set(foodData.map(food=>food.id)).size,241);
  const names=[...new Set([...foodData.flatMap(declaredAllergens),...Object.keys(aliasGroups),'땅콩','우유','게'])];
  let cases=0, blocked=0, complete=0;
  for(const food of foodData){
    if(food.ingredientsComplete===true)complete++;
    for(const name of names){
      cases++;
      const preferences={allergyStatus:'specified',allergens:[name]};
      const allowed=mealPartPermitted(food,preferences);
      assert.equal(typeof allowed,'boolean',food.id);
      if(expectedRisk(food,name)){
        blocked++;
        assert.equal(allowed,false,food.id+' '+name);
      }
      if(!allowed)assert.equal(mealPartPermitted(food,{...preferences,allergens:[name,'땅콩']}),false,food.id+' '+name);
      assert.equal(mealIntentPermits(food,{...mealConditionDefaults('balanced'),avoidIngredients:[name]},{}),allowed,food.id+' '+name);
    }
  }
  t.diagnostic(JSON.stringify({catalog:foodData.length,checkedAllergyLabels:names.length,cases,expectedBlocked:blocked,
    verifiedIngredientMetadata:complete,unknownIngredientMetadata:foodData.length-complete,
    supplierCrossContactUnverified:foodData.filter(food=>food.crossContact!=='verified').length}));
});


const planners=['balanced','diet','bulk','protein','light','mild','moderate'];
const allergyCases=[
  { id:'none',allergyStatus:'none',allergens:[] },
  { id:'egg-and-soy',allergyStatus:'specified',allergens:['달걀','대두'] },
  { id:'fish-and-shellfish',allergyStatus:'specified',allergens:['생선','갑각류'] },
  { id:'unconfirmed',allergyStatus:'specified',allergens:[] },
  { id:'milk-and-peanut',allergyStatus:'specified',allergens:['우유','땅콩'] },
];
const avoidCases=[
  {id:'none',avoidIngredients:[]},
  {id:'fish',avoidIngredients:['생선']},
  {id:'meat',avoidIngredients:['육류']},
  {id:'nonfried-mild',avoidIngredients:[],avoidFried:true,spice:'mild'},
];
const allStock=new Map(foodData.map(food=>[food.id,food.stock]));
const stockCases=[
  { id:'plenty', usage:{} },
  { id:'reserve-first', usage:{ 'rice-white':Number.MAX_SAFE_INTEGER,'main-chicken':Number.MAX_SAFE_INTEGER } },
  { id:'sold-out', usage:allStock },
];
const foodById=new Map(foodData.map(food=>[food.id,food]));
const nutrients=['kcal','carbs','protein','fat','sugar','sodium','fiber'];
const oneDecimal=value=>Math.round(value*10)/10;
function verifyMeal(design,{preferences,conditions,region,phase,usage},message){
  assert.ok(design.packing.length>=2&&design.packing.length<=7,message);
  const picks=design.parts.filter(part=>!design.excludedIds.includes(part.foodId));
  assert.equal(new Set(picks.map(part=>part.foodId)).size,picks.length,message);
  assert.deepEqual(picks.map(p=>[p.foodId,p.servingGrams]),design.packing.map(row=>[row.foodId,row.grams]),message);
  assert.ok(design.totals.weight>0&&design.totals.weight<=mealPackCapacity,message);
  assert.equal(design.totals.weight,oneDecimal(picks.reduce((sum,part)=>sum+part.servingGrams,0)),message);
  assert.equal(picks.filter(part=>part.category==='rice').length,1,message);
  assert.equal(picks.filter(part=>part.category==='main').length,1,message);
  for(const part of picks){
    const food=foodById.get(part.foodId);
    assert.ok(food?.available&&food.areaIds.includes(region),message);
    assert.ok(!food.phases||food.phases.includes(phase),message);
    assert.ok(food.nutritionConfidence!=='unverified',message);
    assert.ok(part.stockUnits+(usage instanceof Map?usage.get(part.foodId)??0:usage[part.foodId]??0)<=food.stock+1e-9,message);
    assert.ok(preferences.allergens.every(name=>!expectedRisk(food,name)),message+' '+part.name);
    assert.ok(conditions.avoidIngredients.every(name=>!expectedRisk(food,name)),message+' '+part.name);
    if (conditions.avoidFried) assert.equal(part.fried,false,message);
    if (conditions.spice==='mild') assert.equal(part.spicy,0,message);
    for(const name of nutrients){
      const data=food.nutritionPer100g&&Object.hasOwn(food.nutritionPer100g,name);
      const expected=(data?food.nutritionPer100g:food.nutrition)?.[name];
      assert.equal(part.nutrition[name],Number.isFinite(expected)?oneDecimal(expected*part.servingGrams/(data?100:food.servingGrams)):null,message);
    }
  }
  for(const name of nutrients) {
    const values=picks.map(part=>part.nutrition[name]);
    assert.equal(design.totals[name],values.every(Number.isFinite)?oneDecimal(values.reduce((sum,value)=>sum+value,0)):null,message);
  }
}

function pairwise(axes){
  const possible=product(axes.map(axis=>axis.map((_,index)=>index)));
  const pairKeys=tuple=>tuple.flatMap((value,index)=>tuple.slice(index+1).map((other,offset)=>[index,value,index+offset+1,other].join(':')));
  const candidates=possible.map(tuple=>({tuple,keys:pairKeys(tuple)}));
  const uncovered=new Set(candidates.flatMap(candidate=>candidate.keys));
  const pairCount=uncovered.size, selected=[];
  while(uncovered.size){
    let best=null, score=0;
    for(const candidate of candidates){
      const remaining=candidate.keys.filter(key=>uncovered.has(key)).length;
      if(remaining>score){best=candidate;score=remaining;}
    }
    assert.ok(best);
    selected.push(best.tuple.map((level,index)=>axes[index][level]));
    for(const key of best.keys)uncovered.delete(key);
  }
  return {selected,pairCount,fullCount:possible.length};
}

test('QA-DOM-11 covers every pair of diet, allergy, food exclusion, phase, region and stock',t=>{
  const axes=[planners,allergyCases,avoidCases,['pre','post'],['busan-gangseo','busan-saha','gyeongnam'],stockCases];
  const { selected,pairCount,fullCount }=pairwise(axes);
  let meals=0,empty=0;
  for(const [goal,preferences,avoid,phase,region,stock] of selected){
    const conditions={...mealConditionDefaults(goal),...avoid};
    const label=[goal,preferences.id,avoid.id,phase,region,stock.id].join('/');
    const inputs={foods:foodData,areaId:region,phase,goal,conditions,preferences,usage:stock.usage};
    const food=composeMeal(inputs);
    assert.deepEqual(composeMeal(inputs),food,label);
    if(region==='gyeongnam'||stock.id==='sold-out'||preferences.id==='unconfirmed'){
      assert.equal(food,null,label);
    }
    if(!food){empty++;continue;}
    meals++;
    verifyMeal(food,{preferences,conditions,region,phase,usage:stock.usage},label);
    const sides=food.parts.filter(part=>part.category==='side');
    if(sides.length){
      const removed=updateMealExclusions(food,[sides[0].foodId]);
      assert.equal(removed.packing.some(part=>part.foodId===sides[0].foodId),false,label);
      assert.deepEqual(updateMealExclusions(removed,[]),food,label);
    }
  }
  assert.equal(meals+empty,selected.length);
  assert.ok(meals>=10&&empty>=10);
  t.diagnostic(JSON.stringify({testedTuples:selected.length,fullFactorialTuples:fullCount,pairsCovered:pairCount,meals,empty}));
});

test('QA-DOM-12 full three-way coverage for goal, allergy profile, and fixed order state',t=>{
  const existing=composeMeal({foods:foodData,areaId:area.id,goal:'bulk'});
  assert.ok(existing);
  const slot={id:'2027-01-02-post',phase:'post',receiveAt:'2027-01-03T01:00:00Z',
    cutoffAt:'2027-01-02T17:00:00Z',status:'planned'};
  let cases=0, protectedSnapshots=0, refreshed=0;
  for(const [goal,preferences,status] of product([['diet','bulk','mild'],allergyCases.slice(0,3),['planned','locked','skipped']])){
    const conditions=mealConditionDefaults(goal), label=goal+'/'+preferences.id+'/'+status;
    const ctx={profile:{areaId:area.id,preferences,mealDesign:{revision:2,goal,conditions}},
      orders:[{...slot,status,design:existing,receipt:{areaId:area.id}}]};
    const result=assignModularOrders([{deliveries:[slot]}],ctx,{foods:foodData},true,Date.parse(now))[0].deliveries[0];
    cases++;
    if(status==='planned'){
      assert.ok(result.design,label);
      assert.notEqual(result.design,existing,label);
      assert.equal(result.design.goal,goal,label);
      verifyMeal(result.design,{preferences,conditions,region:area.id,phase:'post',usage:{}},label);
      refreshed++;
    }else{
      assert.equal(result.design,existing,label);
      protectedSnapshots++;
    }
  }
  assert.equal(cases,27);
  t.diagnostic(JSON.stringify({cases,protectedSnapshots,refreshed,fullFactorial:'3×3×3'}));
});
