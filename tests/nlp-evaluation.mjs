import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDatabase } from '../server/local-db.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const artifacts = resolve(root, '.local/nlp-evaluation');
const baselineRevision = '5ddddf30a56d796ebfe7f1f61fc337b8d3497927';
const corpusText = (await readFile(new URL('./nlp-evaluation-cases.json', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
const corpus = JSON.parse(corpusText);
const corpusHash = createHash('sha256').update(corpusText).digest('hex');
const baselineOnly = process.argv.includes('--baseline-only');
const warmupText = '실행 시간 측정을 위한 예열 샘플입니다.';

function repoCommand(file, args, cwd = root) {
  return execFileSync(file, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).toString('utf8');
}

async function baselineWorker() {
  const sha = repoCommand('git', ['rev-parse', baselineRevision]).trim();
  const source = resolve(artifacts, 'v6-' + sha);
  const entry = resolve(source, 'dist/server/index.js');
  if (!existsSync(entry)) {
    await mkdir(source, { recursive: true });
    const archive = resolve(artifacts, 'v6-' + sha + '.tar');
    repoCommand('git', ['archive', '--format=tar', '--output=' + archive, sha]);
    const tar = process.platform === 'win32' && process.env.SystemRoot
      ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
    repoCommand(tar, ['-xf', archive, '-C', source]);
    repoCommand(process.execPath, ['scripts/build.mjs'], source);
  }
  return { worker: (await import(pathToFileURL(entry).href)).default, sha };
}

function makeApi(worker) {
  const DB = openDatabase();
  let nextCase = 0;
  const env = {
    DB,
    BAMT_TEST_NOW: corpus.asOf,
    BAMT_FETCH_MODEL: async () => { throw Error('An external inference request is not part of this evaluation.'); },
  };
  async function request(path, method, payload, token, index) {
    const headers = {
      'content-type': 'application/json',
      'cf-connecting-ip': '192.0.2.' + (1 + Math.floor(index / 24)),
      ...(token && { authorization: 'Bearer ' + token }),
    };
    const response = await worker.fetch(new Request('http://bamt.test/api/' + path, {
      method,
      headers,
      body: payload === undefined ? undefined : JSON.stringify(payload),
    }), env);
    const result = await response.json();
    assert.ok(response.ok, method + ' /api/' + path + ' returned ' + response.status);
    return result;
  }
  return {
    close: () => DB.close(),
    async analyze(text, domain, nlp) {
      const index = nextCase++;
      const { token } = await request('sessions', 'POST', undefined, undefined, index);
      const payload = domain === 'meal' ? { stateText: text } : { text };
      if (nlp) payload.nlp = nlp;
      const start = performance.now();
      const result = await request(domain === 'meal' ? 'meal-design' : 'parse', 'POST', payload, token, index);
      return { result, milliseconds: performance.now() - start };
    }
  };
}

function compareSets(expected, actual) {
  const wanted = new Set(expected);
  const got = new Set(actual);
  const matches = [...wanted].filter(value => got.has(value)).length;
  return { exact: matches === wanted.size && matches === got.size, matches, expected: wanted.size, actual: got.size };
}

function mealLabels(labels) {
  const result = new Set(labels.filter(label => label !== 'balanced' && label !== 'unclear'));
  if (result.has('light')) {
    result.add('small');
    result.add('no-fried');
  }
  return [...result].sort();
}

function mealReading(view) {
  const { goal, conditions, provider, modelStatus } = view.profile.mealDesign;
  const labels = [
    ...(goal === 'light' || conditions.energy === 'low' ? ['light'] : []),
    ...(conditions.protein === 'high' ? ['protein'] : []),
    ...(conditions.portion === 'small' ? ['small'] : []),
    ...(conditions.spice === 'mild' ? ['mild'] : []),
    ...(conditions.avoidFried ? ['no-fried'] : []),
  ];
  return { labels: mealLabels(labels), avoids: conditions.avoidIngredients, provider, modelStatus };
}

function shiftReading(response, expected) {
  const { pattern, requestType, questions, modelStatus, provider } = response;
  const kinds = pattern.cycle?.map(shift => shift.kind[0]).join('') ?? null;
  const activeClocks = (pattern.cycle ?? []).filter(shift => shift.kind !== 'off').map(shift => [shift.start, shift.end]);
  const date = pattern.startDate ?? null;
  const overrides = pattern.overrides ?? null;
  const clarification = requestType === 'clarify' && Object.keys(pattern).length === 0 && Boolean(questions?.length);
  const unexpectedPattern = expected.overrides ? Boolean(pattern.cycle || pattern.startDate) : Boolean(overrides);
  const exact = expected.clarify ? clarification
    : !clarification && !unexpectedPattern
      && (!expected.kinds || kinds === expected.kinds)
      && (!expected.time || (kinds === 'nnnnoo' && activeClocks.length === 4
        && activeClocks.every(pair => pair[0] === expected.time[0] && pair[1] === expected.time[1])))
      && (!expected.date || date === expected.date)
      && (!expected.overrides || JSON.stringify(overrides) === JSON.stringify(expected.overrides));
  return {
    exact,
    kinds, activeClocks, date, overrides, clarification, provider, modelStatus,
    unsafeClarification: Boolean(expected.clarify && Object.keys(pattern).length),
  };
}

function round(number) {
  return Math.round(number * 100) / 100;
}

function timing(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const total = sorted.reduce((sum, value) => sum + value, 0);
  const percentile = quantile => sorted[Math.max(0, Math.ceil(sorted.length * quantile) - 1)] ?? 0;
  return { meanMs: round(total / Math.max(sorted.length, 1)), p50Ms: round(percentile(0.5)), p95Ms: round(percentile(0.95)) };
}

function compactResult({ rows, ...result }) {
  return Object.fromEntries(Object.entries(result).map(([name, value]) => {
    if (value && typeof value === 'object' && Object.hasOwn(value, 'failures')) {
      const { failures, ...metric } = value;
      return [name, metric];
    }
    return [name, value];
  }));
}

function domainSummary(rows, grade) {
  const assessed = rows.map(grade);
  const exact = assessed.filter(result => result.exact).length;
  const totals = assessed.reduce((sum, result) => ({
    matches: sum.matches + (result.matches ?? 0),
    expected: sum.expected + (result.expected ?? 0),
    actual: sum.actual + (result.actual ?? 0),
  }), { matches: 0, expected: 0, actual: 0 });
  return {
    exact,
    total: assessed.length,
    exactPct: round(100 * exact / assessed.length),
    ...(totals.actual + totals.expected ? { microF1: round(200 * totals.matches / (totals.actual + totals.expected)) } : {}),
    failures: rows.filter((_, index) => !assessed[index].exact).map(row => row.id),
  };
}

function routeSummary(rows) {
  const meal = rows.filter(row => row.domain === 'meal');
  const shift = rows.filter(row => row.domain === 'shift');
  const exclusions = meal.filter(row => row.expected.avoids.length);
  const clarification = shift.filter(row => row.expected.clarify);
  const countKinds = (value, search) => [...(value ?? '')].filter(code => search.includes(code)).length;
  const measured = (field, test) => domainSummary(shift.filter(row => row.expected[field]), row => ({ exact: test(row) }));
  const statusCounts = samples => samples.reduce((counts, row) => {
    counts[row.actual.modelStatus] = (counts[row.actual.modelStatus] ?? 0) + 1;
    return counts;
  }, {});
  return {
    meal: domainSummary(meal, row => row.grade),
    shift: domainSummary(shift, row => row.grade),
    mealExclusions: domainSummary(exclusions, row => compareSets(row.expected.avoids, row.actual.avoids)),
    mealComposite: domainSummary(meal.filter(row =>
      row.expected.labels.includes('protein') && row.expected.labels.length > 1
      || row.expected.labels.includes('mild') && row.expected.labels.length > 1), row => row.grade),
    mealNegation: domainSummary(meal.filter(row =>
      Number(row.id.slice(1)) >= 31 && Number(row.id.slice(1)) <= 40), row => row.grade),
    shiftWorkCounts: measured('kinds', row => Boolean(row.actual.kinds)
      && ['d', 'n', 'e'].every(kind => countKinds(row.actual.kinds, kind) === countKinds(row.expected.kinds, kind))),
    shiftOffCounts: measured('kinds', row => Boolean(row.actual.kinds)
      && countKinds(row.actual.kinds, 'o') === countKinds(row.expected.kinds, 'o')),
    shiftKindOrder: measured('kinds', row => row.expected.kinds === row.actual.kinds),
    shiftTimes: measured('time', row => row.actual.activeClocks.length === 4
      && row.actual.activeClocks.every(pair => JSON.stringify(pair) === JSON.stringify(row.expected.time))),
    shiftStartDates: measured('date', row => row.actual.date === row.expected.date),
    shiftOverrides: measured('overrides', row => JSON.stringify(row.actual.overrides) === JSON.stringify(row.expected.overrides)),
    shiftClarification: domainSummary(clarification, row => row.grade),
    shiftUnsafeClarification: clarification.filter(row => row.actual.unsafeClarification).map(row => row.id),
    timing: timing(rows.map(row => row.milliseconds)),
    statuses: statusCounts(rows),
    statusesByDomain: { meal: statusCounts(meal), shift: statusCounts(shift) },
  };
}

async function runRoute(worker, cases, semanticResults) {
  const api = makeApi(worker);
  try {
    const rows = [];
    for (const item of cases) {
      const inference = semanticResults?.get(item.id)?.hybrid;
      const { result, milliseconds } = await api.analyze(item.text, item.domain, inference);
      if (item.domain === 'meal') {
        const actual = mealReading(result);
        const labels = compareSets(item.expected.labels, actual.labels);
        const avoid = compareSets(item.expected.avoids, actual.avoids);
        rows.push({ ...item, actual, grade: { ...labels, exact: labels.exact && avoid.exact }, milliseconds: round(milliseconds) });
      } else {
        const actual = shiftReading(result, item.expected);
        rows.push({ ...item, actual, grade: { exact: actual.exact }, milliseconds: round(milliseconds) });
      }
    }
    return { ...routeSummary(rows), rows };
  } finally {
    api.close();
  }
}

async function runShiftDevelopmentProbes(worker, classify) {
  const api = makeApi(worker);
  const probes = [
    ['내일만 그날 칸 비워줘.', { overrides: { '2026-11-28': { kind: 'off' } } }],
    ['해가 있는 시간에 일하는 날이 사흘, 휴무 하루 주기예요.', { kinds: 'dddo' }],
  ];
  try {
    const rows = [];
    for (const [text, expected] of probes) {
      const nlp = await classify(text, 'shift');
      const { result: baseline } = await api.analyze(text, 'shift');
      const { result: hybrid } = await api.analyze(text, 'shift', nlp);
      rows.push({ text, expected, labels: nlp.labels, rules: shiftReading(baseline, expected), hybrid: shiftReading(hybrid, expected) });
    }
    return rows;
  } finally {
    api.close();
  }
}

async function evaluateModel(cases) {
  const { ANCHORS, classifyText } = await import('../web/nlp-intents.mjs');
  const { createEmbedder } = await import('../web/nlp-runtime.mjs');
  const createAt = performance.now();
  const embed = await createEmbedder(name => readFile(new URL('../web/assets/nlp/' + name, import.meta.url)));
  const [sample] = await embed([warmupText]);
  assert.ok(sample.length > 0 && sample.every(Number.isFinite));
  const firstInferenceMs = performance.now() - createAt;
  const anchorSet = [...new Set(Object.values(ANCHORS).flatMap(domain => Object.values(domain).flat()))];
  const [first, second] = await embed(['비교 기준 문장은 벡터로 계산해요.', '근무표를 화요일에만 바꿔요.']);
  assert.ok(first.some((value, index) => value !== second[index]), 'Distinct token inputs must not share an identical fake embedding.');
  const anchorAt = performance.now();
  const anchors = new Map();
  for (let index = 0; index < anchorSet.length; index += 32) {
    const batch = anchorSet.slice(index, index + 32);
    const values = await embed(batch);
    batch.forEach((text, offset) => anchors.set(text, values[offset]));
  }
  const anchorPreparationMs = performance.now() - anchorAt;
  const embedWithAnchors = async texts => {
    const needed = texts.filter(text => !anchors.has(text));
    const guesses = needed.length ? await embed(needed) : [];
    let offset = 0;
    return texts.map(text => anchors.get(text) ?? guesses[offset++]);
  };
  const classify = (text, domain) => classifyText(text, domain, embedWithAnchors);
  const isCompound = text => /[,;]|[.!?]\s*\S|지만|는데|그리고|그\s*다음/u.test(text);
  const rows = [];
  for (const item of cases) {
    assert.ok(!anchors.has(item.text), 'Held-out text overlaps a prototype: ' + item.id);
    const start = performance.now();
    const hybrid = await classify(item.text, item.domain);
    const milliseconds = performance.now() - start;
    const raw = hybrid.rawLabels ?? hybrid.semanticLabels ?? hybrid.labels;
    const actual = item.domain === 'meal' ? mealLabels(raw) : raw;
    rows.push({ ...item, hybrid, actual, milliseconds: round(milliseconds),
      grade: compareSets(item.domain === 'meal' ? item.expected.labels : item.semantic, actual) });
  }
  const diagnostics = {
    embeddingDimensions: sample.length,
    anchorCount: anchors.size,
    firstInferenceMs: round(firstInferenceMs),
    anchorPreparationMs: round(anchorPreparationMs),
    timing: timing(rows.map(row => row.milliseconds)),
    singleClauseTiming: timing(rows.filter(row => !isCompound(row.text)).map(row => row.milliseconds)),
    compoundTiming: timing(rows.filter(row => isCompound(row.text)).map(row => row.milliseconds)),
    peakRssMiB: round(process.resourceUsage().maxRSS / 1024),
    meal: domainSummary(rows.filter(row => row.domain === 'meal'), row => row.grade),
    shift: domainSummary(rows.filter(row => row.domain === 'shift'), row => row.grade),
    rows,
  };
  return { diagnostics, byId: new Map(rows.map(row => [row.id, row])), classify };
}

const cases = [
  ...corpus.meal.map(([id, text, labels, avoids = []]) => ({ id, text, domain: 'meal', expected: { labels: mealLabels(labels), avoids } })),
  ...corpus.shift.map(([id, text, semantic, expected]) => ({ id, text, domain: 'shift', semantic, expected })),
];
assert.ok(corpus.meal.length >= 50 && corpus.shift.length >= 50, 'Each domain needs at least 50 held-out samples.');
assert.equal(new Set(cases.map(item => item.text)).size, cases.length);
assert.equal(new Set(cases.map(item => item.id)).size, cases.length);
await mkdir(artifacts, { recursive: true });
const modelA = await baselineWorker();
const report = {
  evaluation: 'BAMT V6 rules VS local pretrained model VS V7 hybrid',
  asOf: corpus.asOf,
  corpus: { sha256: corpusHash, meal: corpus.meal.length, shift: corpus.shift.length },
  baselineRevision: modelA.sha,
  modelA: await runRoute(modelA.worker, cases),
};
if (!baselineOnly) {
  const model = await evaluateModel(cases);
  report.modelB = model.diagnostics;
  const worker = (await import('../dist/server/index.js')).default;
  report.modelC = await runRoute(worker, cases, model.byId);
  report.shiftDevelopmentProbes = await runShiftDevelopmentProbes(worker, model.classify);
}
const reportPath = resolve(artifacts, baselineOnly ? 'baseline.json' : 'comparison.json');
await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ ...report, shiftDevelopmentProbes: undefined, modelA: compactResult(report.modelA),
  ...(report.modelB && { modelB: compactResult(report.modelB) }),
  ...(report.modelC && { modelC: compactResult(report.modelC) }), reportPath }, null, 2));
