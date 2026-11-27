import assert from 'node:assert/strict';
import test from 'node:test';
import { bamtClaudeShift } from '../server/claude.mjs';
import { parseBamtInput } from '../server/language.mjs';

const now = Date.parse('2026-11-27T06:30:00Z');
const account = {
  pattern: { templateId:'custom', startDate:'2026-11-27', cycle:[{kind:'night',start:'12:00',end:'22:00'},{kind:'off'}], overrides:{} },
  profile: { preferences:{} },
};
const local = text => parseBamtInput(text, account, now);
const cycle = draft => draft.pattern.cycle?.map(row=>row.kind[0]).join('');
const shift = (kind, days, start = null, end = null) => ({ kind, days, start, end });
const response = groups => ({action:'create',question:'none',startDate:null,groups,overrides:[]});

test('S-3: ordinary evening words identify a shift without changing a clock marker', () => {
  for (const word of ['오후','저녁','이브닝','석간']) {
    const draft = local(`${word} 4일 근무하고 2일 쉬어요.`);
    assert.equal(cycle(draft), 'eeeeoo', word);
    assert.deepEqual(draft.pattern.cycle[0], {kind:'evening',start:'14:00',end:'22:00'});
    assert.equal(draft.reference, true);
  }
  assert.equal(cycle(local('주간 3일, 오후 2일, 휴무 2일')), 'dddeeoo');
  assert.equal(cycle(local('낮 2일, 밤 이틀, 비번 이틀')), 'ddnnoo');
  const spoken = local('밤 10시 출근해서 아침 6시 퇴근, 5일 일하고 2일 쉬어요.');
  assert.equal(cycle(spoken), 'nnnnnoo');
  assert.deepEqual(spoken.pattern.cycle[0], {kind:'night',start:'22:00',end:'06:00'});
});

test('S-3: exact clock ranges before or after counts stay bound to the corresponding shifts', () => {
  const night = local('야간 19:00~07:00 4일 하고 이틀 쉬어요');
  assert.equal(cycle(night), 'nnnnoo');
  assert.deepEqual(night.pattern.cycle[0], {kind:'night',start:'19:00',end:'07:00'});
  assert.equal(night.reference, false);
  const mixed = local('주간 3일 07:00~15:00, 오후 2일 15:00~23:00, 그 다음 2일 쉬어요.');
  assert.equal(cycle(mixed), 'dddeeoo');
  assert.deepEqual(mixed.pattern.cycle[0], {kind:'day',start:'07:00',end:'15:00'});
  assert.deepEqual(mixed.pattern.cycle[3], {kind:'evening',start:'15:00',end:'23:00'});
  assert.deepEqual(local('12월 2일만 야간 22:00~06:00으로 바뀌었어요.').pattern.overrides,
    {'2026-12-02':{kind:'night',start:'22:00',end:'06:00'}});
  assert.equal(local('내일부터 야간 4일 근무, 2일 휴무').pattern.startDate, '2026-11-28');
});

test('S-4: proposed new shifts use reference clocks unless the user explicitly keeps existing hours', () => {
  const text = '4조 2교대예요. 주주야야비휴휴휴';
  const draft = local(text);
  assert.equal(cycle(draft), 'ddnnoooo');
  assert.equal(draft.reference, true);
  assert.deepEqual(draft.pattern.cycle[2], {kind:'night',start:'19:00',end:'07:00'});
  const model = response([shift('day',2),shift('night',2,'12:00','22:00'),shift('off',4)]);
  const fromClaude = bamtClaudeShift(model,text,draft,account);
  assert.deepEqual(fromClaude.pattern.cycle, draft.pattern.cycle);
  assert.equal(fromClaude.reference, true);
  const keep = '야간 이틀, 휴무 이틀. 기존 근무시간은 그대로 유지해 주세요.';
  assert.deepEqual(local(keep).pattern.cycle[0], account.pattern.cycle[0]);
  const explicit = '야간 12:00~22:00 이틀, 휴무 이틀';
  assert.deepEqual(local(explicit).pattern.cycle[0], account.pattern.cycle[0]);
});

test('S-5: exact shift codes preserve one date per symbol and reject a model-shortened cycle', () => {
  const text = '주주야야비비휴휴 순서로 돌아가요.';
  const draft = local(text);
  assert.equal(cycle(draft), 'ddnnoooo');
  assert.equal(cycle(local('주주야야비휴')), 'ddnnoo');
  assert.equal(cycle(local('주/오/야/비/휴 순서예요.')), 'denoo');
  assert.equal(cycle(local('내일부터 휴휴휴')), 'ooo');
  assert.equal(local('주주야야비휴 또는 주주야야비비휴휴').requestType, 'clarify');
  assert.equal(local('주주야야비휴이거나 주주야야비비휴휴').requestType, 'clarify');
  const short = response([shift('day',2),shift('night',2),shift('off',2)]);
  const misordered = response([shift('night',2),shift('day',2),shift('off',4)]);
  assert.equal(bamtClaudeShift(short,text,draft,account), null);
  assert.equal(bamtClaudeShift(misordered,text,draft,account), null);
});
