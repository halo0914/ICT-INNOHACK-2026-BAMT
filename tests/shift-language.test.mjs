import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';

const now = '2026-11-27T06:30:00.000Z';
let fixtureNumber = 0;
const cycleKinds = ({ cycle = [] }) => cycle.map(({ kind }) => kind[0]).join('');
const clockPair = ({ cycle = [] }) => cycle.filter(entry => entry.kind !== 'off').map(({ start, end }) => [start, end]);

const utterances = [
  ['나 밤에 4일 일하고 이틀씩 쉬어.', { kinds: 'nnnnoo' }],
  ['사흘 일하고 하루 쉬는 패턴이야.', { kinds: 'nnno' }],
  ['야간으로 나흘 근무한 다음 이틀 휴무야.', { kinds: 'nnnnoo' }],
  ['4일 출근하고 2일 쉬는 걸 계속 반복해.', { kinds: 'nnnnoo' }],
  ['밤 근무를 나흘 하고 이틀 쉬는 식으로 돌아가.', { kinds: 'nnnnoo' }],
  ['야간 4일 근무하고 2일 쉬어요.', { kinds: 'nnnnoo' }],
  ['4일은 야간, 2일은 휴무예요.', { kinds: 'nnnnoo' }],
  ['야간삼일쉬는날이틀', { kinds: 'nnnoo' }],
  ['낮 근무 사흘 하고 하루 쉴래.', { kinds: 'dddo' }],
  ['하루 야간을 한 뒤 이틀 휴무', { kinds: 'noo' }],
  ['주간 5일, 휴무 2일.', { kinds: 'dddddoo' }],
  ['저녁 일곱 시에 출근해서 아침 일곱 시에 퇴근해.', { time: ['19:00', '07:00'] }],
  ['밤 10시에 일 시작하고 다음 날 6시에 끝나.', { time: ['22:00', '06:00'] }],
  ['오후 8시부터 다음 날 오전 5시까지 근무해.', { time: ['20:00', '05:00'] }],
  ['출근은 19시고 퇴근은 다음 날 7시 반이야.', { time: ['19:00', '07:30'] }],
  ['저녁 여덟 시에 들어가서 아침 여섯 시 삼십 분에 나와.', { time: ['20:00', '06:30'] }],
  ['출근 20:15 퇴근 06:45.', { time: ['20:15', '06:45'] }],
  ['오후8시출근오전6시퇴근', { time: ['20:00', '06:00'] }],
  ['퇴근만 아침 여덟 시로 늦춰 줘.', { time: ['19:00', '08:00'] }],
  ['이틀은 주간이고 그다음 이틀은 야간이고 이틀 쉬어.', { kinds: 'ddnnoo' }],
  ['주간 4일, 휴무 2일, 야간 4일, 휴무 2일로 반복돼.', { kinds: 'ddddoonnnnoo' }],
  ['월요일부터 금요일까지만 야간근무하고 주말엔 쉬어.', { kinds: 'nnnnnoo', date: '2026-11-23' }],
  ['평일에만 주간 일하고 주말은 휴무예요.', { kinds: 'dddddoo', date: '2026-11-23' }],
  ['이번 주부터 야간근무 4일 하고 이틀 쉬어.', { kinds: 'nnnnoo', date: '2026-11-23' }],
  ['다음 주부터 주간 이틀 야간 이틀 휴무 이틀로 돌려요.', { kinds: 'ddnnoo', date: '2026-11-30' }],
  ['주기는 모레부터 시작해.', { date: '2026-11-29' }],
  ['2026-12-05부터 밤 근무 나흘, 이틀 휴무로 시작.', { kinds: 'nnnnoo', date: '2026-12-05' }],
  ['다음 주 화요일만 쉬는 날로 바꿔줘.', { overrides: { '2026-12-01': { kind: 'off' } } }],
  ['이번 금요일은 두 시간 늦게 퇴근해.', { overrides: { '2026-11-27': { kind: 'night', start: '19:00', end: '09:00' } } }],
  ['내일은 원래 쉬는 날인데 출근해야 해.', { initial: '2026-11-24', overrides: { '2026-11-28': { kind: 'night', start: '19:00', end: '07:00' } } }],
  ['모레는 연차로 바꿔줘.', { overrides: { '2026-11-29': { kind: 'off' } } }],
  ['다음 주 수요일 하루만 저녁 8시에서 아침 6시로 일해.', { overrides: { '2026-12-02': { kind: 'night', start: '20:00', end: '06:00' } } }],
  ['나는 2교대 근무해.', { clarify: true }],
  ['야간인 것 같은데 3일 아니면 4일 일할 거야.', { clarify: true }],
  ['오전 19시에 출근하고 7시에 퇴근.', { clarify: true }],
  ['지금 너무 피곤하다.', { clarify: true }],
  ['19시에 출근해서 다음 날 21시에 끝나.', { clarify: true }],
  ['2026-02-31부터 시작해 줘.', { clarify: true }],
  ['7시에 출근하고 10시에 마쳐.', { clarify: true }],
  ['다음주화요일만쉬게 바꿔 줘.', { overrides: { '2026-12-01': { kind: 'off' } } }],
  ['이번 금요일과 다음 주 화요일 다 쉬어.', { clarify: true }]
];

function fixture(t, extraEnv = {}) {
  const origin = ++fixtureNumber;
  const db = openDatabase();
  t.after(() => db.close());
  const env = { DB: db, BAMT_TEST_NOW: now, ...extraEnv };
  const call = async (path, method = 'GET', token, payload, network = 0) => {
    const response = await worker.fetch(new Request('http://bamt.test/api/' + path, {
      method,
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.' + (origin * 5 + network),
        ...(token && { authorization: 'Bearer ' + token }) },
      body: payload === undefined ? undefined : JSON.stringify(payload)
    }), env);
    return { status: response.status, payload: await response.json() };
  };
  return { call };
}

test('자유 입력과 모호한 요청을 구분하는 한국어 근무표 평가', async t => {
  const { call } = fixture(t);
  for (const [index, [utterance, expected]] of utterances.entries()) {
    await t.test(utterance, async () => {
      const session = await call('sessions', 'POST', undefined, undefined, Math.floor(index / 15));
      assert.equal(session.status, 201);
      const { token } = session.payload;
      if (expected.initial) await call('account', 'PATCH', token, { pattern: { startDate: expected.initial } });
      const { status, payload } = await call('parse', 'POST', token, { text: utterance, consent: true });
      assert.equal(status, 200);
      assert.equal(payload.provider, 'local');
      assert.equal(payload.modelStatus, 'unconfigured');
      if (expected.clarify) {
        assert.equal(payload.requestType, 'clarify');
        assert.deepEqual(payload.pattern, {});
        assert.ok(payload.questions?.length);
      } else {
        assert.ok(Object.keys(payload.pattern).length);
        if (expected.kinds) assert.equal(cycleKinds(payload.pattern), expected.kinds);
        if (expected.time) assert.deepEqual(clockPair(payload.pattern)[0], expected.time);
        if (expected.date) assert.equal(payload.pattern.startDate, expected.date);
        if (expected.overrides) assert.deepEqual(payload.pattern.overrides, expected.overrides);
      }
    });
  }
});

function modelReply(draft) {
  return Response.json({ status: 'completed', output: [{ type: 'message',
    content: [{ type: 'output_text', text: JSON.stringify(draft) }] }] });
}

const modelShift = { kind: 'night', start: '22:00', end: '06:30', nextDay: true };
const modelDraft = {
  requestType: 'modify', startDate: null, cycle: [],
  overrides: [{ date: '2026-12-01', ...modelShift }], questions: [], usedExistingTimes: false
};

test('근무표 모델 요청은 명시적 동의와 엄격한 스키마를 사용한다', async t => {
  let upstreamCalls = 0;
  const { call } = fixture(t, {
    BAMT_AI_API_KEY: 'test-key', BAMT_FETCH_MODEL: async (url, init) => {
      upstreamCalls++;
      assert.equal(url, 'https://api.openai.com/v1/responses');
      const payload = JSON.parse(init.body);
      const input = JSON.parse(payload.input);
      assert.equal(payload.text.format.type, 'json_schema');
      assert.equal(payload.text.format.strict, true);
      assert.equal(payload.text.format.schema.additionalProperties, false);
      assert.equal(payload.store, false);
      assert.deepEqual(Object.keys(input.context).sort(), ['pattern','timeZone','today']);
      assert.deepEqual(Object.keys(input.context.pattern).sort(), ['cycle','overrides','startDate']);
      assert.equal(input.context.today, '2026-11-27');
      return modelReply(modelDraft);
    }
  });
  const { payload: { token } } = await call('sessions', 'POST');
  const original = await call('account', 'GET', token);
  const wording = '내 근무 시간을 그날만 저녁에 더 늦게 시작해 볼까 싶어.';
  const withoutConsent = await call('parse', 'POST', token, { text: wording });
  assert.equal(withoutConsent.payload.modelStatus, 'consent_required');
  assert.equal(upstreamCalls, 0);
  const remote = await call('parse', 'POST', token, { text: wording, consent: true });
  assert.equal(upstreamCalls, 1);
  assert.equal(remote.payload.provider, 'openai');
  assert.equal(remote.payload.modelStatus, 'success');
  assert.deepEqual(remote.payload.pattern, { overrides: {
    '2026-12-01': { kind: 'night', start: '22:00', end: '06:30' }
  } });
  assert.deepEqual((await call('account', 'GET', token)).payload.pattern, original.payload.pattern);
});

test('스키마를 만족해도 날짜나 자정 표시가 잘못된 모델 결과는 버린다', async t => {
  const { call } = fixture(t, { BAMT_AI_API_KEY: 'test-key',
    BAMT_FETCH_MODEL: async () => modelReply({ ...modelDraft, overrides: [
      { date: '2026-02-30', ...modelShift, nextDay: false }
    ] })
  });
  const { payload: { token } } = await call('sessions', 'POST');
  const result = await call('parse', 'POST', token, { text: '다음 주 화요일만 쉬는 날로 바꿔줘.', consent: true });
  assert.equal(result.payload.provider, 'local');
  assert.equal(result.payload.modelStatus, 'failed');
  assert.deepEqual(result.payload.pattern.overrides, { '2026-12-01': { kind: 'off' } });
});

test('모델이 정보가 부족하다고 판단하면 기존 일정에서 임의로 채우지 않는다', async t => {
  const { call } = fixture(t, { BAMT_AI_API_KEY: 'test-key',
    BAMT_FETCH_MODEL: async () => modelReply({ ...modelDraft, requestType: 'clarify', overrides: [], questions: ['times'] })
  });
  const { payload: { token } } = await call('sessions', 'POST');
  const result = await call('parse', 'POST', token, { text: '야간 4일 근무하고 2일 쉬어요.', consent: true });
  assert.equal(result.payload.provider, 'openai');
  assert.equal(result.payload.modelStatus, 'success');
  assert.equal(result.payload.requestType, 'clarify');
  assert.deepEqual(result.payload.pattern, {});
  assert.deepEqual(result.payload.questions, ['출근 시간과 퇴근 시간을 오전·오후 또는 24시간 기준으로 알려 주세요.']);
});
