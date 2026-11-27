import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const chromePath = process.env.BAMT_CHROME || 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe';
const output = resolve('.local', 'browser');
await mkdir(output, { recursive: true });
const fixture = await mkdtemp(join(output, 'fixture-'));
const server = spawn(process.execPath, ['server/local.mjs'], {
  env: { ...process.env, PORT: '0', BAMT_DB: join(fixture, 'bamt.sqlite') }, windowsHide: true
});
let origin, chrome, websocket;
server.stdout.on('data', data => { origin ||= /BAMT (http:\/\/127\.0\.0\.1:\d+)/.exec(String(data))?.[1]; });
server.stderr.on('data', data => process.stderr.write(data));

async function until(predicate, label) {
  for (let i = 0; i < 100; i++) {
    try { const result = await predicate(); if (result) return result; } catch {}
    await delay(130);
  }
  throw Error('Browser did not reach: ' + label);
}

try {
  await until(() => origin, 'local server');
  const health = await (await fetch(origin + '/api/health')).json();
  assert.deepEqual(health, { ok: true, meals: 6, pilotAreas: 2 });
  const profile = join(fixture, 'chrome');
  chrome = spawn(chromePath, ['--headless', '--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--no-first-run', '--disable-extensions', '--disable-background-networking', 'about:blank'],
  { windowsHide: true, stdio: 'ignore' });
  const port = await until(async () => /^\d+/.exec(await readFile(join(profile, 'DevToolsActivePort'), 'utf8'))?.[0], 'Chrome');
  const endpoint = 'http://127.0.0.1:' + port;
  const [metadata, pages] = await Promise.all(['version', 'list'].map(async item => (await fetch(endpoint + '/json/' + item)).json()));
  websocket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await once(websocket, 'open');
  let sequence = 0;
  const pending = new Map(), exceptions = [];
  websocket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text);
    if (message.method === 'Fetch.requestPaused') {
      void send('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 503,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json; charset=utf-8' }],
        body: Buffer.from(JSON.stringify({ error: { message: '테스트 저장소 연결 실패' } })).toString('base64')
      }).catch(error => exceptions.push(error.message));
      return;
    }
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    websocket.send(JSON.stringify({ id, method, params }));
  });
  const run = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
    return result.result.value;
  };
  const has = label => run('document.body.innerText.includes(' + JSON.stringify(label) + ')');
  const present = selector => run('Boolean(document.querySelector(' + JSON.stringify(selector) + '))');
  const click = selector => run('document.querySelector(' + JSON.stringify(selector) + ').click()');
  const change = (selector, value) => run(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const submit = selector => run('document.querySelector(' + JSON.stringify(selector) + ').requestSubmit()');
  const nav = async route => {
    await run('location.hash=' + JSON.stringify(route));
    await until(() => run('location.hash===' + JSON.stringify('#' + route)), route);
  };
  const screenshot = async name => {
    const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(join(output, name), Buffer.from(result.data, 'base64'));
  };
  const dimensions = (width, height, mobile) => send('Emulation.setDeviceMetricsOverride', { width, height, mobile, deviceScaleFactor: 1 });

  await send('Page.enable');
  await send('Runtime.enable');
  await dimensions(1440, 1000, false);
  await send('Page.navigate', { url: origin });
  await until(() => run("Boolean(document.querySelector('.hero-photo img')?.naturalWidth)"), 'desktop hero photo');
  await screenshot('desktop.png');
  await dimensions(390, 844, true);
  assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
  await screenshot('mobile.png');

  await nav('shifts');
  await until(() => present('#pattern-form'), 'shift form');
  assert.equal(await run("document.querySelectorAll('[data-action=shift-day]').length"), 30);
  await click('[data-action=days][data-id="14"]');
  await until(() => run("document.querySelectorAll('[data-action=shift-day]').length===14"), '14-day forecast');
  const voice = await run('typeof (window.SpeechRecognition || window.webkitSpeechRecognition)');
  if (voice === 'function') {
    await send('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'denied', origin });
    await click('[data-action=voice]');
    await until(() => present('dialog[open] #voice-form'), 'voice permission explanation');
    await submit('#voice-form');
    await until(() => present('#voice-status.inline-error'), 'real microphone permission-denied fallback');
  }
  await change('#natural-input', '저녁 7시에 출근하고 아침 7시에 퇴근해. 야간근무 4일 하고 이틀 쉬어.');
  await submit('#parse-form');
  await until(() => present('#parse-modal'), 'structured natural-language preview');
  assert.equal(await run("document.querySelector('#parse-modal [name=cycleStart]').value"), '19:00');
  await submit('#parse-modal');
  await until(() => has('확인한 내용을 반영했어요'), 'apply preview');

  await nav('meals');
  await until(() => present('#preferences-form'), 'meal preferences');
  await change('#preferences-form [name=likes]', '닭고기');
  await change('#preferences-form [name=avoids]', '생선');
  await change('#preferences-form [name=allergens]', '대두');
  await change('#preferences-form [name=protein]', 'high');
  await submit('#preferences-form');
  await until(() => has('저장한 선호를 반영해'), 'recommendation recomputed');
  await screenshot('meal-results.png');

  await nav('subscription');
  await until(() => present('#subscription-form [name=consent]'), 'mock subscription form');
  await click('#subscription-form [value=both]');
  await until(() => has('출근 전 수령 가능'), 'integrated subscription quote');
  await click('#subscription-form [value=post]');
  await change('#receiving-form [name=commuteMinutes]', '43');
  await submit('#receiving-form');
  await until(() => has('수령 조건과 예정 일정을 갱신했어요'), 'receiving setting saved');
  await click('#subscription-form [name=consent]');
  await submit('#subscription-form');
  await until(() => has('모의 결제가 끝났어요'), 'mock subscription persisted');
  await nav('deliveries');
  await until(() => present('[data-order-action=skip]'), 'upcoming delivery entry');
  await screenshot('deliveries.png');
  await click('[data-order-action=skip]');
  await until(() => present('dialog[open] #order-form'), 'skip confirmation');
  await submit('#order-form');
  await until(() => present('[data-order-action=restore]'), 'persisted skipped order');
  await send('Page.reload');
  await until(() => present('[data-order-action=restore]'), 'skipped order after reload');

  await nav('analytics');
  await until(async () => await has('직선거리') && await has('시뮬레이션'), 'dispatch analytics');
  assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
  await send('Fetch.enable', { patterns: [{ urlPattern: origin + '/api/account*' }] });
  await send('Page.navigate', { url: origin + '/?storage-smoke=1#meals' });
  await until(async () => await has('테스트 저장소 연결 실패') && await present('.meal-photo'), 'stored-account failure keeps public meal catalog');
  await send('Fetch.disable');
  assert.deepEqual(exceptions, []);
  console.log(JSON.stringify({ browser: metadata.Browser, health, voiceConstructor: voice,
    checked: ['390px mobile', '1440px desktop', 'calendar', 'parser preview', 'recommendation',
      'mock subscription', 'skip and reload', 'dispatch', 'storage degraded mode'], exceptions }));
} finally {
  websocket?.close();
  if (chrome?.exitCode === null) chrome.kill();
  if (server.exitCode === null) server.kill();
}
