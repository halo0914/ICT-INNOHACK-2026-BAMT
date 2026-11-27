import assert from 'node:assert/strict';
import test from 'node:test';
import {parseBamtInput} from '../server/language.mjs';
import {parseHybridMealIntent} from '../server/meal-design.mjs';

const now=Date.parse('2026-11-27T06:30:00.000Z');
const account={pattern:{templateId:'custom',startDate:'2026-11-27',
  cycle:[{kind:'night',start:'19:00',end:'07:00'},{kind:'night',start:'19:00',end:'07:00'},{kind:'off'}],overrides:{}}};

test('QA-LANG-01 alternative or pending shift details must not create a savable preview',()=>{
  for(const text of [
    '내일 출근하는지 쉬는지 확인부터 해야 해요.',
    '이틀 근무하는 건지 이틀 쉬는 건지 헷갈립니다.',
    '오늘 주간 근무와 휴무를 동시에 저장해 줘.',
    '내일 야간? 아직 담당자에게 회신을 못 받았습니다.',
  ]){
    const draft=parseBamtInput(text,account,now,['night']);
    assert.equal(draft.requestType,'clarify',text);
    assert.deepEqual(draft.pattern,{},text);
    assert.ok(draft.questions.length>0,text);
  }
});

test('QA-LANG-02 parallel wording across different days and confirmed alternative shifts still parse',()=>{
  const override=parseBamtInput('내일은 원래 휴무인데 야간으로 출근하기로 했어.',account,now);
  assert.equal(override.pattern.overrides['2026-11-28'].kind,'night');
  const confirmed=parseBamtInput('주간 이틀, 야간 이틀, 휴무 이틀을 반복해.',account,now);
  assert.deepEqual(confirmed.pattern.cycle.map(x=>x.kind),['day','day','night','night','off','off']);
});

test('QA-LANG-03 requested omissions apply across polite and list forms without reviving negated goals',()=>{
  assert.deepEqual(parseHybridMealIntent('기본 식단으로, 달걀이랑 우유는 넣지 마십시오.').conditions.avoidIngredients,['달걀','우유']);
  assert.deepEqual(parseHybridMealIntent('생선은 도시락에 얹지 말아 주세요.').conditions.avoidIngredients,['생선']);
  assert.equal(parseHybridMealIntent('튀긴 반찬은 사양하겠습니다.').conditions.avoidFried,true);
  assert.equal(parseHybridMealIntent('벌크업을 하는 건 아니고 보통으로 주세요.').goal,'balanced');
});
