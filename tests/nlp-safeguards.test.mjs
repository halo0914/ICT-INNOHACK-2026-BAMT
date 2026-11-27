import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseBamtInput } from '../server/language.mjs';
import { parseHybridMealIntent } from '../server/meal-design.mjs';
import { templates } from '../server/schedule.mjs';
import { bamtNlpHints } from '../web/nlp-contract.mjs';
import { classifyText } from '../web/nlp-intents.mjs';
import { createEmbedder } from '../web/nlp-runtime.mjs';

test('semantic hints cannot override explicit negation, preference or ingredient exclusions', () => {
  const stopped = parseHybridMealIntent('운동은 안 하고 있어요. 매운 음식이 꼭 싫은 건 아니에요.', ['protein','mild']);
  assert.equal(stopped.conditions.protein,'regular');
  assert.equal(stopped.conditions.spice,'any');
  const result = parseHybridMealIntent('단백질은 충분히 챙기고 싶고, 튀김은 피하고 싶어요. 닭고기랑 달걀도 빼 주세요.', ['small']);
  assert.equal(result.modelStatus,'rules');
  assert.equal(result.conditions.protein,'high');
  assert.equal(result.conditions.portion,'regular');
  assert.equal(result.conditions.avoidFried,true);
  assert.deepEqual(result.conditions.avoidIngredients,['닭고기','달걀']);
  const complementary = parseHybridMealIntent('매운 음식은 피하고 싶어요.', ['small']);
  assert.equal(complementary.modelStatus,'hybrid');
  assert.equal(complementary.conditions.spice,'mild');
  assert.equal(complementary.conditions.portion,'small');
  const avoid = parseHybridMealIntent('메밀과 땅콩 없이 주세요. 생선은 꼭 제외할 필요 없어요.', []);
  assert.deepEqual(avoid.conditions.avoidIngredients,['메밀','땅콩']);
});

test('semantic hint payload rejects unexpected facts or labels', () => {
  const valid = { version:1, domain:'shift', labels:['off','exception'] };
  assert.deepEqual(bamtNlpHints(valid,'shift'),valid.labels);
  assert.deepEqual(bamtNlpHints({ ...valid, labels:['off','off'] },'shift'),['off']);
  for (const invalid of [{ ...valid, cycle:[] }, { ...valid, domain:'meal' }, { ...valid, labels:['off','allergy-bypass'] }]) {
    assert.equal(bamtNlpHints(invalid,'shift'),null);
  }
});

test('schedule analysis distinguishes hypothetical edits, calendar anchors and exact durations', () => {
  const now = new Date('2026-11-27T06:30:00Z');
  const account = { pattern: { startDate:'2026-11-27', cycle:templates[0].cycle }, profile:{ preferences:{} } };
  for (const input of ['만약 이번 일요일 연차를 쓰면 일정이 어떻게 돼?', '모레 근무는 휴무로 잡으면 안 돼.',
    '이번 토요일 밤인지는 아직 몰라. 근무가 있을 거야.']) {
    const result = parseBamtInput(input,account,now,['off','night']);
    assert.equal(result.requestType,'clarify');
    assert.deepEqual(result.pattern,{});
  }
  const draft = parseBamtInput('12월 2일을 첫날로 첫 나흘은 밤 출근, 그 뒤 이틀은 쉽니다.', account, now, ['day','repeat']);
  assert.equal(draft.pattern.startDate,'2026-12-02');
  assert.deepEqual(draft.pattern.cycle.map(({kind}) => kind),['night','night','night','night','off','off']);
  const edited = parseBamtInput('새 근무 주기의 첫날을 모레로 잡아줘.', account, now, ['day','repeat']);
  assert.deepEqual(edited.pattern,{ startDate:'2026-11-29' });
  assert.equal(parseBamtInput('내일은 휴무가 아니고 출근해야 해.', account, now, ['off']).pattern.overrides['2026-11-28'].kind,'night');
  assert.deepEqual(parseBamtInput('모레는 출근 안 해요.', account, now, ['night']).pattern.overrides,
    { '2026-11-29':{ kind:'off' } });
});

test('actual pretrained embeddings can change a shift draft without changing parsed durations', async () => {
  const text = '사흘 일하고 이틀 쉬어요. 아침 일찍 현장에 갔다가 오후 일찍 와요.';
  const now = new Date('2026-11-27T06:30:00Z');
  const account = { pattern: { startDate:'2026-11-27', cycle:templates[0].cycle }, profile:{ preferences:{} } };
  const embed = createEmbedder(name => readFile(new URL('../web/assets/nlp/' + name, import.meta.url)));
  const hints = await classifyText(text,'shift',embed);
  const plain = parseBamtInput(text,account,now);
  const draft = parseBamtInput(text,account,now,hints.labels);
  assert.ok(hints.labels.includes('day'));
  assert.equal(draft.modelStatus,'hybrid');
  assert.deepEqual(plain.pattern.cycle.map(({kind}) => kind),['night','night','night','off','off']);
  assert.deepEqual(draft.pattern.cycle.map(({kind}) => kind),['day','day','day','off','off']);
  assert.equal(draft.reference,true);
});
