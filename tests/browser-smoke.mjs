import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const chromePath = process.env.BAMT_CHROME || 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe';
const hosted = process.env.BAMT_SMOKE_SITE ? new URL(process.env.BAMT_SMOKE_SITE) : null;
if (hosted && hosted.origin !== 'https://bamt-innohack-2026.kh103229.chatgpt.site') throw Error('Unexpected BAMT smoke target');
const output = resolve('.local', 'ux-qa', hosted ? 'hosted-smoke' : 'local');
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
  const own = () => run("(async()=>{const r=await fetch('/api/account?days=30',{headers:{authorization:'Bearer '+localStorage.getItem('bamt.session')}});return r.json()})()");
  const noFiller = () => run("!/AI 생성 예시|AI 추천 예시|입력 내용을 규칙으로 분석했어요|교대근무표를 기준으로 받을 식단이에요|도시락을 구성하는 완조리 음식이에요|좋아하는 식재료|좋아하는 재료/.test(document.body.innerText)");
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
  assert.ok(await has('메뉴 예시'));
  assert.ok(await present('footer .footer-license[href="/assets/fonts/NanumSquare-OFL.txt"]'));
  assert.ok(!(await present('a[href="#analytics"], [data-action=photo-credits]')));
  assert.ok(await noFiller());
  assert.equal(await run("document.querySelectorAll('#menu [data-menu-id]').length"), 6);
  assert.ok(await run("Array.from(document.querySelectorAll('#menu [data-menu-id]')).every(el=>el.querySelector('img')&&el.querySelector('.menu-price')&&el.querySelector('h3'))"));
  assert.ok(await run("(async()=>{const title=document.getElementById('weekly-title');const fonts=await document.fonts.load('800 24px NanumSquare',title.textContent);return getComputedStyle(title).fontFamily.includes('NanumSquare') && fonts.some(face=>face.status==='loaded')})()"));
  assert.equal(await run("[...document.querySelectorAll('main h2')].some(x=>x.textContent.includes('추천 식단')||x.textContent.includes('퇴근 후 메뉴'))"), false);
  await screenshot('desktop.png');
  await dimensions(390, 844, true);
  assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
  await screenshot('mobile.png');
  const foodDetail = '#menu [data-action=meal-detail][data-id=chicken-tofu]';
  await until(() => present(foodDetail), 'whole meal card');
  for (const width of [320, 390, 1440]) {
    await dimensions(width, width < 600 ? 844 : 1000, width < 600);
    assert.ok(await run(`(()=>{const button=document.querySelector('${foodDetail}');return button.scrollWidth<=button.clientWidth+1&&getComputedStyle(button).whiteSpace==='nowrap'})()`), width + ' detail button clip');
    await click(foodDetail);
    await until(() => present('dialog[open] .heating-label'), 'heating details');
    assert.ok(await noFiller());
    assert.ok(await run("(()=>{const label=document.querySelector('dialog .heating-label');const range=document.createRange();range.selectNodeContents(label);return range.getClientRects().length===1&&document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1})()"), width + ' heating label wrap');
    await screenshot('heating-' + width + '.png');
    await click('dialog [data-action=dialog-close]');
  }
  await dimensions(390, 844, true);

  await nav('subscription');
  await until(() => present('#receiving-form [name=scheduleMode]'), 'direct receipt form');
  assert.equal(await run("document.querySelector('#receiving-form [name=scheduleMode]').value"), 'direct');
  assert.ok(!(await present('[name=commuteMinutes], [name=sleepAt], [name=receiveAfter], [name=originLat]')));
  assert.equal((await own()).pattern.configured,false);
  await until(() => present('#subscription-form button[type=submit]:disabled'), 'unset receipt blocks mock payment');
  await change('#receiving-form [name=postReceipt]', '07:35');
  const days = await run("[1,2].map(offset=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+offset*86400000)))");
  for (const day of days) {
    const selector = `[data-receipt-calendar="post"] [data-action=receipt-date][data-id="${day}"]`;
    if (!(await present(selector))) await click('[data-receipt-calendar="post"] [data-action=receipt-month][data-id="1"]');
    await click(selector);
  }
  await change('#receiving-form [name=addressBase]', '부산광역시 강서구 시연로 1');
  await submit('#receiving-form');
  await until(() => has('수령 조건과 예정 일정을 갱신했어요'), 'direct receipt saved without a work pattern');
  const direct = (await own()).profile.receiptSchedule;
  assert.equal(direct.post,'07:35');
  assert.deepEqual(direct.dates,days);
  assert.equal((await own()).pattern.configured,false);
  await until(() => present('#quote-preview [data-quote-total]'), 'direct receipt can be quoted before shifts');
  for (const width of [320,375,390,430,768,1024,1440]) {
    await dimensions(width,width < 768 ? 844 : 1000,width < 768);
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'), width + ' receipt screen overflow');
    await screenshot(`v11-receiving-${width}.png`);
  }
  await dimensions(1440,1000,false);
  await nav('shifts');
  await until(() => present('#pattern-form'), 'shift form');
  const monthHeading = '[data-calendar-month]';
  await until(() => present(monthHeading), 'year and month at the top of the working calendar');
  const initialMonth = await run("document.querySelector('[data-calendar-month]').textContent");
  assert.match(initialMonth, /^\d{4}년 \d{1,2}월$/u);
  await until(() => present('[data-action=shift-day][aria-current=date]'), 'today highlighted in the Korean calendar');
  await click('[data-action=calendar-prev]');
  assert.notEqual(await run("document.querySelector('[data-calendar-month]').textContent"), initialMonth);
  await click('[data-action=calendar-next]');
  assert.equal(await run("document.querySelector('[data-calendar-month]').textContent"), initialMonth);
  const [initialYear, initialMonthNumber] = initialMonth.match(/\d+/g).map(Number);
  for (let month = initialMonthNumber; month < 12; month++) await click('[data-action=calendar-next]');
  assert.ok(await has(`${initialYear}년 12월`));
  await click('[data-action=calendar-next]');
  assert.ok(await has(`${initialYear + 1}년 1월`));
  await until(() => run(`Boolean(document.querySelector('[data-action=shift-day][data-id="${initialYear + 1}-01-01"]'))`), 'server provides January dates after crossing the year');
  await click('[data-action=calendar-prev]');
  for (let month = 12; month > initialMonthNumber; month--) await click('[data-action=calendar-prev]');
  await until(() => present('[data-action=shift-day][aria-current=date]'), 'current month restored');
  for (const width of [320,390,1440]) {
    await dimensions(width, width < 600 ? 844 : 1000, width < 600);
    assert.ok(await run("(()=>{const e=document.querySelector('#pattern-form [data-cycle-row]:not(.is-off)');return e.innerText.includes('근무 구분')&&e.innerText.includes('출근 시간')&&e.innerText.includes('퇴근 시간')&&e.innerText.includes('다음 날')&&e.scrollWidth<=e.clientWidth+1})()"), width + ' shift labels');
    assert.ok(await run("Array.from(document.querySelectorAll('#pattern-form [data-cycle-row]:not(.is-off) input[type=time]')).every(input=>input.clientWidth>=115&&input.labels.length===1)"), width + ' readable time controls');
  }
  await dimensions(390, 844, true);
  assert.ok((await run("document.querySelectorAll('[data-action=shift-day]').length")) >= 28);
  const voice = await run('typeof (window.SpeechRecognition || window.webkitSpeechRecognition)');
  if (voice === 'function') {
    await send('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'denied', origin });
    await click('[data-action=voice]');
    await until(() => present('dialog[open] #voice-form'), 'voice permission explanation');
    await submit('#voice-form');
    await until(() => present('#voice-status.inline-error'), 'real microphone permission-denied fallback');
  }
  await change('#natural-input', '그냥 좋은 저녁이에요.');
  await submit('#parse-form');
  await until(() => run("Boolean(document.querySelector('#parse-form [data-form-error]').textContent.trim())"), 'unrecognized text asks for a schedule detail');
  assert.ok(!(await present('dialog[open]')));
  await change('#natural-input', '야간 4일 근무하고 2일 쉬어요. 오후 7시에 출근해서 오전 7시에 퇴근해요. 이번 주기는 오늘부터 시작해요.');
  await submit('#parse-form');
  await until(() => present('#parse-modal'), 'structured natural-language preview');
  assert.equal(await run("document.querySelector('#parse-modal [name=cycleStart]').value"), '19:00');
  assert.equal(await run("document.querySelectorAll('#parse-modal [data-cycle-row].is-off').length"), 2);
  assert.equal(await run("document.querySelector('#parse-modal [name=startDate]').value"), await run("new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())"));
  await submit('#parse-modal');
  await until(() => has('근무표를 저장했어요.'), 'apply text preview');
  await run(`window.SpeechRecognition=class{
    start(){this.onstart();this.onresult({results:[[{transcript:'4일은 야간, 2일은 휴무예요. 출근은 오후 8시, 퇴근은 오전 7시.'}]]});this.onend()}
  }`);
  await click('#parse-form [data-action=voice]');
  await submit('#voice-form');
  await until(() => run("document.querySelector('#natural-input').value.includes('오후 8시')"), 'shift transcript feeds the text form');
  assert.equal((await own()).pattern.cycle[0].start, '19:00');
  await submit('#parse-form');
  await until(() => present('#parse-modal'), 'voice uses schedule preview');
  assert.equal(await run("document.querySelector('#parse-modal [name=cycleStart]').value"), '20:00');
  await submit('#parse-modal');
  await until(() => run("document.querySelector('#pattern-form [name=cycleStart]').value==='20:00'"), 'applied schedule visible in form');
  await send('Page.reload');
  await until(() => run("document.querySelector('#pattern-form [name=cycleStart]')?.value==='20:00'"), 'shift edit persisted after reload');
  assert.equal((await own()).pattern.cycle[0].start, '20:00');
  assert.equal((await own()).profile.receiptSchedule.post, '07:35', 'shift changes cannot replace a direct time');

  await nav('meals');
  await until(() => present('#meal-design-form'), 'simplified meal design');
  assert.ok(await has('어떤 식단을 원하시나요?'));
  assert.ok(!(await has('요즘 몸 상태는 어떠신가요?')));
  assert.ok(!(await present('[name=likes]')));
  assert.ok(await noFiller());
  assert.ok(await present('#meal-design-form button[type=submit]:disabled'));
  await change('#meal-state-input', '달걀 알레르기가 있고 새우도 못 먹어요.');
  await submit('#meal-design-form');
  await until(() => present('[data-action=allergy-confirm][data-id="달걀"]'), 'ingredient safety review');
  await click('[data-action=allergy-confirm][data-id="달걀"]');
  await submit('#meal-confirm-form');
  await until(async () => (await own()).profile.preferences.allergens.includes('달걀'), 'explicit allergy confirmation');
  await click('[data-action=meal-state-reset]');
  await submit('#meal-confirm-form');
  await until(async()=>!(await present('dialog[open]')), 'confirmed preferences reset');
  assert.ok((await own()).profile.preferences.allergens.includes('달걀'), 'reset retains allergy');
  if (voice === 'function') {
    await click('#meal-design-form [data-action=voice]');
    await until(() => present('dialog[open] #voice-form'), 'meal voice permission explanation');
    await submit('#voice-form');
    await until(() => present('#meal-design-form #voice-status.inline-error'), 'meal voice failure leaves manual input');
  }
  const beforeVoice = (await own()).profile.mealDesign?.revision;
  await run(`window.SpeechRecognition=class{
    start(){this.onstart();this.onresult({results:[[{transcript:'운동하고 있어요'}]]});this.onend()}
  }`);
  await click('#meal-design-form [data-action=voice]');
  await submit('#voice-form');
  await until(() => run("document.querySelector('#meal-state-input').value==='운동하고 있어요'"), 'voice transcript available for review');
  assert.equal((await own()).profile.mealDesign?.revision,beforeVoice,'voice transcription does not submit a meal design');
  await change('#meal-state-input', '운동 후 단백질을 충분히 먹고 싶어요.');
  await click("label:has([name=allergyStatus][value=specified])");
  for (const allergy of ['대두','달걀']) if (!(await present(`[name=allergens][value="${allergy}"]:checked`))) {
    await click(`label:has([name=allergens][value="${allergy}"])`);
  }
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
  assert.ok(!(await present('#weekly-meals img')));
  assert.ok(await present('#weekly-meals .weekly-nutrition'));
  assert.ok(await present('#meal-application [data-nutrition-summary]'));
  await change('#meal-state-input', '요즘 다이어트를 하고 있어.');
  await submit('#meal-design-form');
  await until(() => has('다이어트 맞춤 식단이 적용됐어요'), 'diet conditions active');
  const diet = (await own()).mealPlanSummary.nutrition.after;
  assert.ok(diet.kcal > 0);
  await change('#meal-state-input', '벌크업 중인데 튀긴 음식하고 생선은 빼줘.');
  await submit('#meal-design-form');
  await until(() => has('벌크업 맞춤 식단이 적용됐어요'), 'bulking conditions replace diet');
  const bulk = (await own()).mealPlanSummary;
  assert.ok(bulk.nutrition.after.kcal > diet.kcal);
  assert.ok(bulk.nutrition.after.weight > diet.weight);
  assert.ok(await has('튀김 제외'));
  assert.ok(await has('생선 제외'));
  assert.ok(await present('#meal-application [aria-label="변경 전"]'));
  await run("document.querySelector('#meal-application').scrollIntoView()");
  await screenshot('meal-application.png');
  await send('Page.reload');
  await until(() => has('벌크업 맞춤 식단이 적용됐어요'), 'applied bulking conditions survive reload');
  assert.ok(await present('#meal-application [data-nutrition-summary]'));
  assert.ok(await noFiller());
  await run("document.querySelector('#weekly-meals').scrollIntoView()");
  await screenshot('meal-results.png');

  await nav('subscription');
  await until(() => present('#subscription-form [name=consent]'), 'mock subscription form');
  assert.ok(await noFiller());
  await click('#subscription-form [value=both]');
  await until(() => present('#receiving-form [name=preReceipt]:not(:disabled)'), 'integrated receipt field');
  await change('#receiving-form [name=preReceipt]', '17:37');
  await submit('#receiving-form');
  await until(async () => (await own()).profile.receiptSchedule.pre === '17:37', 'exact pre-shift receipt saved');
  await until(async () => await has('159,000원') && await present('#quote-preview [data-quote-total]'), 'integrated subscription quote');
  assert.ok(await run("document.querySelector('#quote-preview [data-quote-total]').textContent.includes('159,000원')"));
  await click('#subscription-form [value=post]');
  await change('#receiving-form [name=addressBase]', '부산광역시 강서구 시연로 1');
  await change('#receiving-form [name=addressDetail]', '모의 수령처');
  await change('#receiving-form [name=addressInstructions]', '시연 전용');
  await submit('#receiving-form');
  await until(() => has('수령 조건과 예정 일정을 갱신했어요'), 'receiving setting saved');
  await send('Page.reload');
  await until(() => run("document.querySelector('#receiving-form [name=addressBase]')?.value === '부산광역시 강서구 시연로 1'"), 'address persisted after reload');
  assert.equal((await own()).profile.deliveryAddress.base, '부산광역시 강서구 시연로 1');
  await change('#receiving-form [name=mode]', 'pickup');
  await change('#receiving-form [name=pickupId]', 'myeongji');
  await until(() => present('.pickup-map-link'), 'selected pickup coordinate link');
  assert.ok(await run("new URL(document.querySelector('.pickup-map-link').href).pathname.endsWith(',35.09501255,128.91178023')"));
  assert.ok(await has('위치 참고 주소'));
  assert.ok(await present('a[href^="https://map.kakao.com/link/map/"]'));
  await run("document.querySelector('.pickup-details').scrollIntoView()");
  await screenshot('pickup-location.png');
  await submit('#receiving-form');
  await until(() => has('87,500원'), 'quote includes pickup discount');
  assert.equal((await own()).profile.deliveryAddress.base, '부산광역시 강서구 시연로 1');
  await change('#receiving-form [name=mode]', 'home');
  await submit('#receiving-form');
  await until(() => run("document.querySelector('[data-quote-total]')?.textContent.includes('89,000원')"), 'home price restored');
  await change('#receiving-form [name=scheduleMode]', 'linked');
  const clock = '#receiving-form input[name=linkedPostTime][type=time]:not(:disabled)';
  await until(() => present(clock), 'linked receipt uses a clock picker');
  assert.ok(!(await present('#receiving-form [name=postOffsetMinutes]')));
  await change(clock, '09:15');
  await submit('#receiving-form');
  await until(async () => (await own()).profile.receiptSchedule.linkedPostTime === '09:15', 'linked clock saved');
  await send('Page.reload');
  await until(() => run("document.querySelector('[name=linkedPostTime]:not(:disabled)')?.value === '09:15'"), 'linked clock after reload');
  const linkedSlot = (await own()).schedule.flatMap(day => day.deliveries).find(slot => slot.status === 'planned');
  assert.match(linkedSlot.receiveAt, /T00:15:00\.000Z$/);
  await change('#receiving-form [name=scheduleMode]', 'direct');
  await submit('#receiving-form');
  await until(async () => (await own()).profile.receiptSchedule.mode === 'direct', 'direct date selection restored');
  await until(() => present('#quote-preview [data-quote-total]'), 'direct quote available again');
  await click('#subscription-form [name=consent]');
  await submit('#subscription-form');
  await until(() => has('모의 결제가 끝났어요'), 'mock subscription persisted');
  await nav('deliveries');
  await until(() => present('[data-order-action=skip]'), 'upcoming delivery entry');
  assert.ok(await has('부산광역시 강서구 시연로 1'));
  const booked = await own();
  const selected = booked.orders.find(item => item.status === 'planned'
    && item.design?.parts.some(part => part.category === 'side'));
  assert.ok(selected, 'eligible order contains a removable side');
  const sideId = selected.design.parts.find(part => part.category === 'side').foodId;
  const removeSide = `dialog [data-action=exclude-food][data-id="${sideId}"]`;
  const restoreSide = `dialog [data-action=restore-food][data-id="${sideId}"]`;
  const detail = `[data-action=design-detail][data-id="${selected.id}"]`;
  const openDetails = async () => {
    await until(() => present(detail), 'specific delivery action');
    await click(detail);
    await until(() => present('dialog[open] [data-design-content]'), 'modular delivery detail');
  };
  await openDetails();
  assert.ok(await noFiller());
  assert.ok(await run("Array.from(document.querySelectorAll('dialog [data-action=exclude-food]')).every(button=>button.dataset.id.startsWith('side-'))"));
  await click(removeSide);
  await until(() => present(restoreSide), 'side excluded');
  const edited = (await own()).orders.find(row => row.id === selected.id);
  assert.equal(edited.receiveAt, selected.receiveAt);
  assert.ok(edited.design.totals.kcal < selected.design.totals.kcal);
  assert.ok(!edited.design.packing.some(part => part.foodId === sideId));
  assert.deepEqual(edited.design.parts.map(part => part.foodId), selected.design.parts.map(part => part.foodId));
  await send('Page.reload');
  await openDetails();
  assert.ok(await present(restoreSide));
  for (const [width, height] of [[320,760],[390,844],[1440,1000]]) {
    await dimensions(width, height, width < 600);
    assert.ok(await run("(()=>{const d=document.querySelector('dialog[open]');return d.scrollWidth<=d.clientWidth+1})()"), width + ' modal overflow');
    assert.ok(await run("(()=>{const b=document.querySelector('dialog [data-action=restore-food]');return b.scrollWidth<=b.clientWidth+1&&b.getBoundingClientRect().height>=36})()"), width + ' button clip');
    await screenshot('detail-' + width + '.png');
  }
  await dimensions(390, 844, true);
  await click(restoreSide);
  await until(() => present(removeSide), 'side restored');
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

  await run("location.hash='analytics'");
  await until(() => present('#weekly-title'), 'retired analytics falls back to home');
  assert.ok(!(await present('#dispatch-form, a[href="#analytics"]')));
  assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
  await nav('profile');
  assert.ok(await noFiller());
  assert.ok(!(await present('[name=likes]')));
  if (!hosted) {
    const simulateAi = () => {
      const real = window.fetch.bind(window);
      window.mockClaudeError = 429;
      window.fetch = async (url, options) => {
        const path = new URL(url,location.href).pathname;
        if (path === '/api/catalog') {
          const response = await real(url,options);
          return Response.json({...await response.json(),aiAvailable:true});
        }
        if (['/api/parse','/api/meal-design'].includes(path) && JSON.parse(options?.body || '{}').modelConsent === true) {
          if (window.mockClaudeError === 0) throw Error('simulated network loss');
          if (window.mockClaudeError === 429) return Response.json({error:{code:'too_many_requests'}},
            {status:429,headers:{'retry-after':'30'}});
          return Response.json({error:{code:'model_unavailable'}},{status:503});
        }
        return real(url,options);
      };
    };
    await send('Page.addScriptToEvaluateOnNewDocument',{source:'('+simulateAi.toString()+')()'});
    await send('Page.navigate',{url:origin+'/?ai-smoke=1#shifts'});
    await until(()=>present('[data-action=ai-consent][data-id=yes]'),'synthetic provider available');
    await click('[data-action=ai-consent][data-id=yes]');
    await change('#natural-input','주주야야비비휴휴 순서로 돌아가요.');
    await submit('#parse-form');
    await until(()=>present('#parse-modal'),'paid quota can fall back to an unsaved exact shift draft');
    assert.equal(await run("document.querySelectorAll('#parse-modal [data-cycle-row]').length"),8);
    assert.ok(await has('AI 분석 연결이 원활하지 않아 기본 분석으로 처리했어요'));
    await click('dialog [data-action=dialog-close]');
    await nav('meals');
    await run('window.mockClaudeError=503');
    const prior = (await own()).profile.mealDesign.revision;
    await change('#meal-state-input','평소보다 식사량을 조금 줄여줘.');
    await submit('#meal-design-form');
    await until(async()=> (await own()).profile.mealDesign.revision > prior && await has('기본 분석으로 처리했어요'),
      'pre-write model outage safely falls back once');
    const saved = (await own()).profile.mealDesign.revision;
    await run('window.mockClaudeError=0');
    await change('#meal-state-input','다이어트 식단으로 만들어줘.');
    await submit('#meal-design-form');
    await until(()=>has('이번 요청을 적용했는지 확인할 수 없어요'),'network failure distinguishes previous result');
    assert.equal((await own()).profile.mealDesign.revision,saved,'ambiguous meal mutation must not be replayed');
    assert.ok(!(await has('AI 분석으로 적용했어요')));
    assert.ok(!(await has('기본 분석으로 적용했어요')));
    await send('Fetch.enable', { patterns: [{ urlPattern: origin + '/api/account*' }] });
    await send('Page.navigate', { url: origin + '/?storage-smoke=1#home' });
    await until(async () => await has('테스트 저장소 연결 실패') && await present('#menu [data-action=meal-detail]'), 'stored-account failure keeps public meal catalog');
    await send('Fetch.disable');
  }
  await send('Page.addScriptToEvaluateOnNewDocument',{
    source: "for (const feature of ['SpeechRecognition','webkitSpeechRecognition']) Object.defineProperty(window,feature,{value:undefined,configurable:true});"
  });
  await send('Page.navigate',{url:origin+'/?voice-unavailable=1#shifts'});
  await until(() => present('#parse-form [data-action=voice]:disabled'), 'unsupported browser disables microphone');
  assert.ok(await has('글로 입력해 주세요'));
  assert.ok(await present('#natural-input:not(:disabled)'));
  assert.deepEqual(exceptions, []);
  console.log(JSON.stringify({ browser: metadata.Browser, health, voiceConstructor: voice, diet, bulk:bulk.nutrition.after,
    checked: ['320–1440px seven widths', 'meal cards', 'NanumSquare license', 'month navigation and year rollover', 'shift labels and persisted text', 'voice denial and persisted transcript',
      'meal personalization and allergy exclusion', 'diet and bulk comparison, accepted tags and reload', 'address persistence and order receipt', 'pickup coordinates, map link and simulated discount quote',
      'direct receipt without shifts', 'integrated exact times', 'linked receipt clock and reload', 'allergy survives baseline reset', 'mock subscription', 'side removal, reload, restore and packing', 'skip and reload', 'retired dispatch route',
      ...(!hosted ? ['429 and 503 fallback','ambiguous network failure without mutation replay','storage degraded mode'] : [])], exceptions }));
} finally {
  websocket?.close();
  if (chrome?.exitCode === null) chrome.kill();
  if (server?.exitCode === null) server.kill();
}
