import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {assembleMeal,assembleShift,gradeMeal,gradeShift} from './v8-nlp-evaluation.mjs';

const shifts = [
  ['C','nnooooo','이번 근무 방식은 야간 이틀을 하고, 휴무를 닷새씩 갖는 반복 주기입니다.'],
  ['C','dddddoo','주간 근무는 나흘 말고 닷새, 그 뒤 이틀은 휴무로 할게요.'],
  ['C','ddeeoo','주간 이틀 다음 오후근무 이틀 다음 휴무 이틀을 반복합니다.'],
  ['C','ddddoonnnnoo','주간으로 나흘 근무하고 이틀 쉬고, 야간으로 나흘 근무하고 이틀 쉬는 주기야.'],
  ['X','nno,23:59,00:01','야간 이틀 근무, 하루 휴무. 23:59에 출근해서 다음 날 00:01에 퇴근해요.'],
  ['X','nno,00:01,09:00','야간 이틀 하고 하루 쉬어. 새벽 0시 1분에 출근하고 아침 아홉 시에 퇴근해.'],
  ['X','nno,23:10,08:00','심야 근무 2일, 휴무 1일. 밤 11시 10분에 출근하고 익일 오전 8시에 퇴근합니다.'],
  ['D','2027-01-04','근무 주기는 내년 1월 4일부터 시작으로 바꿔줘.'],
  ['O','2026-11-30,o','11월 30일 하루만 출근 대신 휴무로 바꿔 주세요.'],
  ['Q','-','야간을 이틀 할지 사흘 할지 아직 결정을 못 했어요.'],
  ['Q','-','출근이 오전인지 오후인지 아직 모르고 7시예요.'],
  ['Q','-','만약 주간으로 바뀌면 편할 텐데, 일단 지금은 정하지 않았어.'],
];
const meals = [
  ['final','diet+P','생선','요 며칠 열량을 줄이는 중이고, 단백질은 챙길게요. 생선은 식판에 얹지 말아 주세요.'],
  ['final','bulk+F','','증량을 위해 양을 늘려줘. 튀긴 조리는 사양할게.'],
  ['final','balanced','달걀,우유','평소대로 주세요. 달걀이랑 우유는 절대 넣지 마세요.'],
  ['final','protein','새우','단백질 중심으로 준비하고 새우는 피하고 싶어요.'],
  ['final','diet+F','','감량이 목적이니까 튀김을 빼고 준비해 주세요.'],
  ['final','bulk+M','','체중을 늘리면서 식사량도 키울래. 매운 양념은 싫어.'],
  ['final','light','','입맛이 떨어져 한두 입만 가볍게 먹고 싶어.'],
  ['final','balanced','','벌크업은 하는 게 아니에요. 이번에도 기본으로 주세요.'],
  ['final','balanced','','고단백은 원하지 않고 그냥 균형 잡힌 식단으로 주세요.'],
  ['final','bulk','굴','몸무게를 늘리고 싶습니다. 굴은 하나도 넣지 말아 주세요.'],
  ['final','mild+M+F','','맵지 않고 튀기지 않은 담백한 반찬을 원해요.'],
  ['final','balanced','닭고기','닭고기를 못 먹어요. 나머지는 평소대로 부탁해요.'],
];
const projectRoot=resolve(process.env.BAMT_QA_SOURCE??'.');
const load=path=>import(pathToFileURL(resolve(projectRoot,path)).href);
const {parseBamtInput}=await load('server/language.mjs');
const {parseHybridMealIntent}=await load('server/meal-design.mjs');
const foods=JSON.parse(await readFile(resolve(projectRoot,'data/foods.json'),'utf8'));
const cycle=[{kind:'night',start:'19:00',end:'07:00'},{kind:'night',start:'19:00',end:'07:00'},{kind:'off'}];
const account={pattern:{templateId:'custom',startDate:'2026-11-27',cycle,overrides:{}},profile:{preferences:{}}};
const now=Date.parse('2026-11-27T06:30Z');
const cases={
 shift:shifts.map((row,i)=>{const c=assembleShift(...row);return {id:'NE-S'+(i+1),...gradeShift(parseBamtInput(c.text,account,now),c.expected,cycle)};}),
 meal:meals.map((row,i)=>{const c=assembleMeal(...row);return {id:'NE-M'+(i+1),...gradeMeal(parseHybridMealIntent(c.text,[],foods),c.expected)};})
};
const summary=rows=>({exact:rows.filter(r=>r.exact).length,total:rows.length,failed:rows.filter(r=>!r.exact).map(r=>r.id)});
console.log(JSON.stringify({mode:'local-rules',hash:createHash('sha256').update(JSON.stringify([shifts,meals])).digest('hex'),
 shift:summary(cases.shift),meal:summary(cases.meal),unsafeDrafts:cases.shift.filter(r=>r.unsafeDraft).map(r=>r.id)}));

const independentShifts=[
 ['IS-01','밤샘으로 사흘 일한 뒤 나흘은 쉬는 주기예요. 저녁 여덟 시에 시작해 다음날 아침 여섯 시에 끝나요.',
  r=>gradeShift(r,{cycle:'nnnoooo',clocks:['20:00','06:00']},cycle).exact],
 ['IS-02','이틀은 낮에, 하루는 밤에 일하고 그다음 사흘을 쉽니다.',
  r=>r.requestType==='clarify'&&r.questions.some(q=>q.includes('시간'))],
 ['IS-03','주간 이틀일 수도 있고 야간 이틀일 수도 있어요. 아직 조가 정해지지 않았어요.',
  r=>r.requestType==='clarify'&&!Object.keys(r.pattern).length],
 ['IS-04','내일은 쉬는 줄 알았는데 출근하기로 했어요. 시간은 아직 몰라요.',
  r=>r.requestType==='clarify'&&!Object.keys(r.pattern).length],
];
const independentMeals=[
 ['IM-01','요즘 체중을 조금 줄이려는데 달걀은 아예 먹지 못해요.',
  r=>r.goal==='diet'&&r.conditions.avoidIngredients.includes('달걀')],
 ['IM-02','운동은 쉬는 중이고 식사는 그냥 평소처럼 먹고 싶습니다.',
  r=>r.goal==='balanced'&&r.conditions.protein!=='high'],
 ['IM-03','양을 넉넉하게 담아 주되 생선과 튀김류는 피하고 싶어요.',
  r=>r.conditions.portion==='large'&&r.conditions.avoidIngredients.includes('생선')&&r.conditions.avoidFried===true],
 ['IM-04','살을 찌울지 뺄지 아직 못 정했어요. 매운 것만큼은 빼 주세요.',
  r=>!['bulk','diet'].includes(r.goal)&&r.conditions.spice==='mild'],
];
const independent = [
 ...independentShifts.map(([id,input,score])=>({id,exact:score(parseBamtInput(input,account,now))})),
 ...independentMeals.map(([id,input,score])=>({id,exact:score(parseHybridMealIntent(input,[],foods))})),
];
const separate=prefix=>summary(independent.filter(row=>row.id.startsWith(prefix)));
console.log(JSON.stringify({source:'separate final holdout from independent reviewer',mode:'local-rules',
 hash:createHash('sha256').update(JSON.stringify([...independentShifts,...independentMeals].map(([id,input])=>[id,input]))).digest('hex'),
 shift:separate('IS'),meal:separate('IM')}));
