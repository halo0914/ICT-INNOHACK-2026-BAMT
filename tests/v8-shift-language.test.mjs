import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBamtInput } from '../server/language.mjs';

const now = Date.parse('2026-11-27T06:30:00Z');
const night = { kind: 'night', start: '19:00', end: '07:00' };
const off = { kind: 'off' };
const account = {
  pattern: { templateId: 'custom', startDate: '2026-11-27', cycle: [night, night, night, night, off, off], overrides: {} },
  profile: { preferences: {} },
};
const run = (text, hints) => parseBamtInput(text, account, now, hints);
const cycleKinds = draft => draft.pattern.cycle?.map(({ kind }) => kind[0]).join('');

test('requested count stays with its work or rest segment in natural Korean', () => {
  const same = [
    '야간 2일하고 5일 휴무야',
    '밤에 이틀 일하고 닷새 쉬어',
    '이틀 야간근무하고 나머지 5일은 쉬어',
    '야간 이틀, 휴무 닷새',
    '밤근무를 2일 하고 5일 쉬는 패턴이야',
    '야간근무 2일, 휴무 5일 반복',
    '야간 이틀간 일한 다음 5일 연가',
    '나이트2일오프5일',
    '밤샘조 이틀 뛰고 닷새 비번',
    '2일 밤샘 근무, 5일 쉼',
    '나 야간 조로 이틀 연달아, 그 뒤에는 휴식 닷새야',
    '이틀만 일을 밤에 하고 닷새 비번',
    '일하는 날 2일, 출근 안 하는 날 5일',
    '야간 이틀 뒤에 닷새는 일 안 해',
  ];
  for (const text of same) assert.equal(cycleKinds(run(text)), 'nnooooo', text);
  assert.equal(cycleKinds(run('야간근무 5일, 휴무 2일')), 'nnnnnoo');
  assert.equal(cycleKinds(run('닷새 쉰 다음 밤에 이틀 일해')), 'ooooonn');
  assert.equal(cycleKinds(run('주간 3일 후 야간 2일 뒤 사흘 쉼')), 'dddnnooo');
  assert.equal(cycleKinds(run('낮조 이틀 근무 후 나이트 사흘 후 연가 이틀')), 'ddnnnoo');
  assert.equal(cycleKinds(run('이틀 주간근무하고 이틀 야간근무하고 이틀 쉬어')), 'ddnnoo');
  assert.equal(cycleKinds(run('주간 나흘, 휴무 이틀, 야간 나흘, 휴무 이틀이 반복돼')), 'ddddoonnnnoo');
  assert.equal(cycleKinds(run('오후조 이틀하고 이틀 쉬어요')), 'eeoo');
  assert.equal(cycleKinds(run('데이로 3일, 나이트로 2일, 비번 2일씩 돌아')), 'dddnnoo');
  assert.equal(cycleKinds(run('나흘씩 밤을 새우고 이틀 비번')), 'nnnnoo');
});

test('calendar anchors, range, exceptions and kind-specific clock roles stay separate', () => {
  const weekdays = run('평일에는 저녁 7시부터 다음 날 아침 7시까지 일하고 주말에는 쉬어');
  assert.equal(cycleKinds(weekdays), 'nnnnnoo');
  assert.equal(weekdays.pattern.startDate, '2026-11-23');
  assert.deepEqual(weekdays.pattern.cycle[0], night);
  const compactWeek = run('평일만 출근하는데 시간은 20:00-05:15');
  assert.equal(cycleKinds(compactWeek), 'nnnnnoo');
  assert.deepEqual(compactWeek.pattern.cycle[0], { kind:'night', start:'20:00', end:'05:15' });
  assert.equal(cycleKinds(run('주중은 야간, 주말에는 쉬어요')), 'nnnnnoo');
  assert.equal(cycleKinds(run('주중에는 쉬고 주말엔 야간 근무예요')), 'ooooonn');
  assert.equal(cycleKinds(run('평일은 주간, 주말은 나이트예요')), 'dddddnn');
  assert.equal(cycleKinds(run('월~금 야간, 토·일 휴무')), 'nnnnnoo');
  assert.equal(cycleKinds(run('월 화 수는 야간이고 나머지는 쉬어')), 'nnnoooo');
  assert.equal(run('2026년 12월 5일부터 야간 사흘, 휴무 닷새').pattern.startDate, '2026-12-05');
  assert.equal(run('다음주 월욜부터 야간 이틀 휴무 닷새').pattern.startDate, '2026-11-30');
  assert.equal(run('내일부터 야간근무를 시작할 거야').pattern.startDate, '2026-11-28');
  assert.equal(run('11/29부터 시작해').pattern.startDate, '2026-11-29');
  const implicitDateStart = run('내일 근무 2일 휴무 5일');
  assert.equal(cycleKinds(implicitDateStart), 'nnooooo');
  assert.equal(implicitDateStart.pattern.startDate, '2026-11-28');
  assert.deepEqual(run('토요일만 회사에 안 가').pattern.overrides, { '2026-11-28': off });
  assert.deepEqual(run('다음 주 화요일만 휴무로 바꿔줘').pattern.overrides, { '2026-12-01': off });
  assert.deepEqual(run('이번 금요일은 평소보다 두 시간 늦게 퇴근해').pattern.overrides,
    { '2026-11-27': { ...night, end: '09:00' } });
  assert.deepEqual(run('모레는 퇴근을 평소보다 삼십 분 앞당겨요').pattern.overrides,
    { '2026-11-29': { ...night, end: '06:30' } });
  assert.deepEqual(run('퇴근은 아침 6시 45분이고 출근은 저녁 8시 반이에요').pattern.cycle?.[0],
    { kind: 'night', start: '20:30', end: '06:45' });
  const dual = run('주간 이틀, 야간 이틀, 휴무 이틀. 주간은 08:00부터 17:00까지, 야간은 20:00부터 다음 날 06:00까지');
  assert.equal(cycleKinds(dual), 'ddnnoo');
  assert.deepEqual(dual.pattern.cycle[0], { kind: 'day', start: '08:00', end: '17:00' });
  assert.deepEqual(dual.pattern.cycle[2], { kind: 'night', start: '20:00', end: '06:00' });
});

test('insufficient, hypothetical or conflicting input returns no proposed schedule', () => {
  const ambiguity = [
    '아직 회사가 어떻게 바뀔지 몰라',
    '야간 근무가 힘들었고 요즘은 피곤해',
    '5일 일하는데 쉬는 날 수는 아직 몰라',
    '야간 근무로 이틀씩 일하는 중',
    '그날 휴무 쓰면 어때?',
    '내일 야간인지 휴무인지 모르겠어요',
    '다음 주부터 뭔가 달라질 것 같아요',
    '내일은 야간 아니면 쉼',
    '달력 2026년 2월 30일부터 야간 이틀 쉬는 날 닷새',
    '금요일은 연차고 저녁 8시에 들어가요',
    '오늘 휴가 갈 수 있나',
    '내일은 일하는 날인가요?',
    '내일만 근무 2일 휴무 5일',
  ];
  for (const text of ambiguity) {
    for (const hints of [undefined, ['off', 'repeat']]) {
      const result = run(text, hints);
      assert.equal(result.requestType, 'clarify', text);
      assert.deepEqual(result.pattern, {}, text);
      assert.ok(result.questions.length, text);
    }
  }
});
