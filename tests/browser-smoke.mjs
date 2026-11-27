import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const chromePath = process.env.BAMT_CHROME || 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe';
const hosted = process.env.BAMT_SMOKE_SITE ? new URL(process.env.BAMT_SMOKE_SITE) : null;
if (hosted && hosted.origin !== 'https://bamt-innohack-2026.kh103229.chatgpt.site') throw Error('Unexpected BAMT smoke target');
const output = resolve('.local', 'modular-qa', hosted ? 'live' : 'local');
await mkdir(output, { recursive: true });
const fixture = await mkdtemp(join(output, 'fixture-'));
const server = hosted ? null : spawn(process.execPath, ['server/local.mjs'], {
  env: { ...process.env, PORT: '0', BAMT_DB: join(fixture, 'bamt.sqlite') }, windowsHide: true
});
let origin = hosted?.origin, chrome, websocket;
server?.stdout.on('data', data => { origin ||= /BAMT (http:\/\/127\.0\.0\.1:\d+)/.exec(String(data))?.[1]; });
server?.stderr.on('data', data => process.stderr.write(data));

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
  chrome = spawn(chromePath, ['--headless', '--incognito', '--remote-debugging-port=0', '--user-data-dir=' + profile,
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
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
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
  assert.equal(await run("new URL(document.querySelector('.hero-photo img').currentSrc).pathname"), '/assets/hero.jpg');
  assert.ok(await has('앞으로 일주일 식단'));
  assert.ok(await has('전체 메뉴'));
  assert.equal(await run("[...document.querySelectorAll('main h2')].some(x=>x.textContent.includes('추천 식단')||x.textContent.includes('퇴근 후 메뉴'))"), false);
  await screenshot('desktop.png');
  await dimensions(390, 844, true);
  assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
  await screenshot('mobile.png');
  await click('[data-action=food-category][data-id=main]');
  const foodDetail = '[data-action=component-detail][data-id=main-chicken]';
  await until(() => present(foodDetail), 'whole menu food');
  for (const width of [320, 390, 1440]) {
    await dimensions(width, width < 600 ? 844 : 1000, width < 600);
    assert.ok(await run(`(()=>{const button=document.querySelector('${foodDetail}');return button.scrollWidth<=button.clientWidth+1&&getComputedStyle(button).whiteSpace==='nowrap'})()`), width + ' detail button clip');
    await click(foodDetail);
    await until(() => present('dialog[open] .heating-label'), 'heating details');
    assert.ok(await run("(()=>{const label=document.querySelector('dialog .heating-label');const range=document.createRange();range.selectNodeContents(label);return range.getClientRects().length===1&&document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1})()"), width + ' heating label wrap');
    await screenshot('heating-' + width + '.png');
    await click('dialog [data-action=dialog-close]');
  }
  await dimensions(390, 844, true);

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
  await until(() => present('#meal-design-form'), 'simplified meal design');
  const own = () => run("(async()=>{const r=await fetch('/api/account?days=30',{headers:{authorization:'Bearer '+localStorage.getItem('bamt.session')}});return r.json()})()");
  if (voice === 'function') {
    await click('#meal-design-form [data-action=voice]');
    await until(() => present('dialog[open] #voice-form'), 'meal voice permission explanation');
    await submit('#voice-form');
    await until(() => present('#meal-design-form #voice-status.inline-error'), 'meal voice failure leaves manual input');
  }
  await run(`window.SpeechRecognition=class{
    start(){this.onstart();this.onresult({results:[[{transcript:'운동하고 있어요'}]]});this.onend()}
  }`);
  await click('#meal-design-form [data-action=voice]');
  await submit('#voice-form');
  await until(() => run("document.querySelector('#meal-state-input').value==='운동하고 있어요'"), 'voice transcript available for review');
  assert.ok(!(await own()).profile.mealDesign, 'voice transcription does not submit a meal design');
  await change('#meal-state-input', '운동 후 단백질을 충분히 먹고 싶어요.');
  await click("label:has([name=likes][value='닭고기'])");
  await click("label:has([name=allergyStatus][value=specified])");
  for (const allergy of ['대두','달걀']) await click(`label:has([name=allergens][value="${allergy}"])`);
  await change('#meal-design-form [name=allergenCustom]', '생선');
  await submit('#meal-design-form');
  const planned = await until(async () => {
    const account = await own();
    return account.profile.mealDesign?.goal === 'protein' && account;
  }, 'current state saved');
  assert.equal(planned.weekly.length, 7);
  assert.ok(planned.weekly.some(day => day.deliveries.some(order => order.design)));
  for (const order of planned.weekly.flatMap(day => day.deliveries).filter(order => order.design)) {
    assert.ok(!order.design.parts.some(part => ['side-egg','main-tofu','main-mackerel','side-anchovy','soup-pollock'].includes(part.foodId)));
  }
  await until(() => present('#weekly-meals [data-action=design-detail]'), 'weekly browser design cards');
  await run("document.querySelector('#weekly-meals').scrollIntoView()");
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
  const booked = await own();
  const selected = booked.orders.find(item => item.status === 'planned'
    && item.design?.parts.some(part => part.foodId === 'side-broccoli'));
  assert.ok(selected, 'eligible order contains broccoli');
  const detail = `[data-action=design-detail][data-id="${selected.id}"]`;
  const openDetails = async () => {
    await until(() => present(detail), 'specific delivery action');
    await click(detail);
    await until(() => present('dialog[open] [data-design-content]'), 'modular delivery detail');
  };
  await openDetails();
  await click('dialog [data-action=exclude-food][data-id=side-broccoli]');
  await until(() => present('dialog [data-action=restore-food][data-id=side-broccoli]'), 'broccoli excluded');
  const edited = (await own()).orders.find(row => row.id === selected.id);
  assert.equal(edited.receiveAt, selected.receiveAt);
  assert.ok(edited.design.totals.kcal < selected.design.totals.kcal);
  assert.ok(!edited.design.packing.some(part => part.foodId === 'side-broccoli'));
  assert.deepEqual(edited.design.parts.map(part => part.foodId), selected.design.parts.map(part => part.foodId));
  await send('Page.reload');
  await openDetails();
  assert.ok(await present('dialog [data-action=restore-food][data-id=side-broccoli]'));
  for (const [width, height] of [[320,760],[390,844],[1440,1000]]) {
    await dimensions(width, height, width < 600);
    assert.ok(await run("(()=>{const d=document.querySelector('dialog[open]');return d.scrollWidth<=d.clientWidth+1})()"), width + ' modal overflow');
    assert.ok(await run("(()=>{const b=document.querySelector('dialog [data-action=restore-food]');return b.scrollWidth<=b.clientWidth+1&&b.getBoundingClientRect().height>=36})()"), width + ' button clip');
    await screenshot('detail-' + width + '.png');
  }
  await dimensions(390, 844, true);
  await click('dialog [data-action=restore-food][data-id=side-broccoli]');
  await until(() => present('dialog [data-action=exclude-food][data-id=side-broccoli]'), 'broccoli restored');
  const restored = (await own()).orders.find(row => row.id === selected.id);
  assert.deepEqual(restored.design.totals, selected.design.totals);
  assert.deepEqual(restored.design.packing, selected.design.packing);
  await click('dialog [data-action=dialog-close]');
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
  await send('Page.navigate', { url: origin + '/?storage-smoke=1#home' });
  await until(async () => await has('테스트 저장소 연결 실패') && await present('[data-action=component-detail]'), 'stored-account failure keeps public meal catalog');
  await send('Fetch.disable');
  assert.deepEqual(exceptions, []);
  console.log(JSON.stringify({ browser: metadata.Browser, health, voiceConstructor: voice,
    checked: ['320px mobile', '390px mobile', '1440px desktop', 'calendar', 'parser preview', 'voice denial and transcript review', 'meal construction and allergy exclusion',
      'mock subscription', 'broccoli removal, reload, restore and packing', 'skip and reload', 'dispatch', 'storage degraded mode'], exceptions }));
} finally {
  websocket?.close();
  if (chrome?.exitCode === null) chrome.kill();
  if (server?.exitCode === null) server.kill();
}
