import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const publicOrigin = 'https://bamt-innohack-2026.kh103229.chatgpt.site';
const hosted = process.env.BAMT_SMOKE_SITE ? new URL(process.env.BAMT_SMOKE_SITE) : null;
if (hosted && hosted.href !== publicOrigin + '/') throw Error('Unexpected BAMT smoke target');
const mode = process.env.BAMT_CORE_MODE || 'fresh';
const nlpRun = process.env.BAMT_NLP_VERIFY === '1';
const purposeRun = process.env.BAMT_PURPOSE_VERIFY === '1';
const forceFallback = process.env.BAMT_NLP_FORCE_FALLBACK === '1';
assert.ok(['fresh', 'seed-legacy', 'returning', 'nlp-benchmark'].includes(mode), 'Unknown BAMT core smoke mode');
assert.ok(!forceFallback || (mode === 'fresh' && !hosted && nlpRun), 'Limit forced failure to isolated local smoke');
if (['seed-legacy','returning'].includes(mode)) assert.ok(hosted, 'Legacy evidence uses the BAMT public site');

const artifacts = resolve('.local', purposeRun ? 'purpose-qa' : nlpRun ? 'nlp-qa' : 'core-qa');
const legacyFile = join(artifacts, 'legacy-guest.json');
await mkdir(artifacts, { recursive: true });
const localOutput = mode === 'nlp-benchmark' ? 'local-benchmark' : forceFallback ? 'local-fallback' : 'local-browser';
const output = join(artifacts, hosted ? 'hosted-' + mode : localOutput);
await mkdir(output, { recursive: true });

async function api(origin, route, { token, method = 'GET', data } = {}) {
  const request = await fetch(origin + '/api/' + route, { method,
    headers: { ...(token && { authorization: 'Bearer ' + token }), ...(data && { 'content-type': 'application/json' }) },
    ...(data && { body: JSON.stringify(data) }) });
  assert.ok(request.ok, route + ' HTTP ' + request.status);
  return request.json();
}

async function seedLegacyGuest() {
  const catalog = await api(publicOrigin, 'catalog');
  assert.equal(catalog.foods.length, nlpRun ? 73 : 15, 'Seed only against the verified previous catalog');
  if (nlpRun) assert.ok(!catalog.nlpAvailable, 'Seed only on Version 6');
  const { token } = await api(publicOrigin, 'sessions', { method: 'POST' });
  assert.match(token, /^[a-f0-9]{64}$/u);
  const commuteMinutes = 42;
  await api(publicOrigin, 'account', { token, method: 'PATCH', data: { profile: {
    commuteMinutes, preferences: { protein: 'high', allergens: ['땅콩'] }
  } } });
  await api(publicOrigin, 'meal-design', { token, method: 'POST', data: {
    stateText: '운동 중이고 단백질을 충분히 먹고 싶어요.', allergens: ['땅콩'], allergyStatus: 'specified'
  } });
  const original = await api(publicOrigin, 'subscription', { token, method: 'POST', data: { planId: 'post', useMealDesign: true } });
  assert.equal(original.profile.mealDesign.goal, 'protein');
  assert.ok(original.orders.some(order => order.status === 'planned' && order.design));
  const seed = { suite: 'bamt-core-synthetic', origin: publicOrigin, token,
    goal: original.profile.mealDesign.goal, commuteMinutes, receiptCount: original.orders.length };
  await writeFile(legacyFile, JSON.stringify(seed), { encoding: 'utf8', mode: 0o600 });
  console.log(JSON.stringify({ catalog: catalog.foods.length, goal: seed.goal, receiptCount: seed.receiptCount }));
}

async function until(predicate, label) {
  for (let i = 0; i < 120; i++) {
    try {
      const result = await predicate();
      if (result) return result;
    } catch {
      // A navigation may replace the execution context while the UI is loading.
    }
    await delay(140);
  }
  throw Error('Browser did not reach: ' + label);
}

const currentMeals = account => account.weekly.flatMap(day => day.deliveries)
  .filter(item => item.status === 'planned' && item.design && item.design.packing.length);
const selectedParts = order => order.design.parts.filter(part => !order.design.excludedIds.includes(part.foodId));
const mealSignature = order => order.design.packing.map(food => food.foodId).sort().join('/');
const roundMetric = value => Math.round(value * 10) / 10;

function accountWeek(account, foodCatalog) {
  assert.equal(account.weekly.length, 7);
  const slots = currentMeals(account);
  assert.ok(slots.length >= 2, 'Multiple eligible receipts should fit in the seven-day window');
  const ids = new Set(foodCatalog.map(food => food.id));
  const samples = slots.map(order => {
    const { kcal, protein, carbs, weight } = order.design.totals;
    assert.ok(Number.isFinite(kcal) && Number.isFinite(protein), 'Core nutrition totals must be known');
    const parts = selectedParts(order);
    assert.ok(parts.every(part => ids.has(part.foodId)), 'Every assigned food must exist in the catalog');
    assert.ok(parts.every(part => !part.allergens.includes('땅콩')), 'Peanut exclusion must apply to the current meal');
    return { receipt: order.receiveAt, id: order.id,
      ids: parts.map(part => part.foodId), mains: parts.filter(part => part.category === 'main').map(part => part.foodId),
      kcal, protein, carbs, weight, portions: parts.map(part => ({ id:part.foodId, grams:part.servingGrams })) };
  });
  const average = key => roundMetric(samples.reduce((sum, input) => sum + input[key], 0) / samples.length);
  const mains = samples.flatMap(item => item.mains);
  return { slots: samples, distinctMeals: new Set(slots.map(mealSignature)).size,
    repeatMains: mains.length - new Set(mains).size, averageKcal: average('kcal'), averageProtein: average('protein'),
    averageCarbs: average('carbs'), averageWeight: average('weight') };
}

async function checkBrowser() {
  const chromePath = process.env.BAMT_CHROME || 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe';
  const fixture = await mkdtemp(join(output, 'fixture-'));
  const server = hosted ? null : spawn(process.execPath, ['server/local.mjs'], {
    env: { ...process.env, PORT: '0', BAMT_DB: join(fixture, 'bamt.sqlite') }, windowsHide: true,
  });
  let origin = hosted?.origin, chrome, socket;
  server?.stdout.on('data', data => { origin ||= /BAMT (http:\/\/127\.0\.0\.1:\d+)/u.exec(String(data))?.[1]; });
  server?.stderr.on('data', data => process.stderr.write(data));

  try {
    await until(() => origin, 'BAMT server');
    const catalog = await api(origin, 'catalog');
    assert.ok(catalog.foods.length >= 70);
    assert.equal((await api(origin, 'health')).ok, true);
    const profile = join(fixture, 'chrome');
    chrome = spawn(chromePath, ['--headless', '--incognito', '--remote-debugging-port=0', '--user-data-dir=' + profile,
      '--no-first-run', '--disable-extensions', '--disable-background-networking', 'about:blank'],
    { windowsHide: true, stdio: 'ignore' });
    const port = await until(async () => /^\d+/u.exec(await readFile(join(profile, 'DevToolsActivePort'), 'utf8'))?.[0], 'Chrome');
    const endpoint = 'http://127.0.0.1:' + port;
    const [metadata, pages] = await Promise.all(['version', 'list'].map(async key => (await fetch(endpoint + '/json/' + key)).json()));
    socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
    await once(socket, 'open');
    let sequence = 0;
    const commands = new Map(), requests = new Map(), recentResponses = new Map(), statuses = [], errors = [];
    const otherOrigins = new Set(), nlpTimings = [];
    let workerSession;
    const paths = ['/api/account', '/api/meal-design', '/api/parse', '/api/sessions', '/api/subscription'];
    socket.addEventListener('message', ({ data }) => {
      const event = JSON.parse(data);
      if (event.method === 'Target.attachedToTarget' && event.params.targetInfo.type === 'worker') {
        workerSession = event.params.sessionId;
        void send('Network.enable', {}, workerSession).catch(() => {});
      }
      if (event.method === 'Target.detachedFromTarget' && event.params.sessionId === workerSession) workerSession = undefined;
      if (event.method === 'Runtime.exceptionThrown') errors.push('Browser runtime exception');
      if (event.method === 'Network.requestWillBeSent') {
        const target = new URL(event.params.request.url);
        if (target.protocol.startsWith('http') && target.origin !== origin) otherOrigins.add(target.origin);
        if (target.origin === origin && (paths.includes(target.pathname) || target.pathname.startsWith('/api/orders/'))) {
          requests.set(event.params.requestId, { method: event.params.request.method, path: target.pathname.replace(/^\/api\/orders\/.+/u, '/api/orders/:id') });
        }
      }
      if (event.method === 'Network.responseReceived' && requests.has(event.params.requestId)) {
        const request = requests.get(event.params.requestId);
        statuses.push({ ...request, status: event.params.response.status });
        recentResponses.set(request.path, event.params.requestId);
        requests.delete(event.params.requestId);
      }
      const command = commands.get(event.id);
      if (!command) return;
      commands.delete(event.id);
      if (event.error) command.reject(Error('Browser command failed'));
      else command.resolve(event.result);
    });
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const id = ++sequence;
      commands.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, ...(sessionId && {sessionId}) }));
    });
    const run = async expression => {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description?.split('\n')[0] ?? result.exceptionDetails.text);
      return result.result.value;
    };
    const present = selector => run('Boolean(document.querySelector(' + JSON.stringify(selector) + '))');
    const click = selector => run('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const value = selector => run('document.querySelector(' + JSON.stringify(selector) + ').value');
    const change = (selector, text) => run('(function(){const field=document.querySelector(' + JSON.stringify(selector) +
      ');field.value=' + JSON.stringify(text) + ';field.dispatchEvent(new Event("input",{bubbles:true}));})()');
    const submit = selector => run('document.querySelector(' + JSON.stringify(selector) + ').requestSubmit()');
    async function recordNlp(context, domain) {
      if (!nlpRun) return;
      const info = await run(`(()=>{ const entry=performance.getEntriesByName('bamt-nlp:${domain}').at(-1);
        return entry && { duration:entry.duration, status:entry.detail?.status }; })()`);
      if (info) nlpTimings.push({ context, durationMs:Math.round(info.duration*10)/10, status:info.status });
    }
    const own = () => run('(async function(){const r=await fetch("/api/account?days=30",{headers:{authorization:"Bearer "+localStorage.getItem("bamt.session")}});if(!r.ok) throw Error("account HTTP "+r.status);return r.json()})()');
    const navigate = async (route, selector) => {
      await run('location.hash=' + JSON.stringify(route));
      await until(() => present(selector), route);
    };
    const dimensions = width => send('Emulation.setDeviceMetricsOverride', {
      width, height: width < 600 ? 844 : 1000, mobile: width < 600, deviceScaleFactor: 1,
    });
    const capture = async (name, selector) => {
      if (selector) await run('document.querySelector(' + JSON.stringify(selector) + ').scrollIntoView({block:"start"})');
      await run('(async function(){await document.fonts.ready; await Promise.race([Promise.all(Array.from(document.images).filter(image=>{const r=image.getBoundingClientRect();return r.height&&r.bottom>0&&r.top<innerHeight}).map(img=>img.decode().catch(()=>{}))),new Promise(resolve=>setTimeout(resolve,1200))]);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))})()');
      const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(join(output, name + '.png'), Buffer.from(image.data, 'base64'));
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    if (nlpRun) await send('Target.setAutoAttach', { autoAttach:true, flatten:true, waitForDebuggerOnStart:false });
    if (forceFallback) await send('Page.addScriptToEvaluateOnNewDocument', {
      source: 'globalThis.Worker=class {constructor(){throw new Error("Synthetic worker failure")}};',
    });
    let legacyScript;
    let legacy;
    if (mode === 'returning') {
      legacy = JSON.parse(await readFile(legacyFile, 'utf8'));
      assert.equal(legacy.suite, 'bamt-core-synthetic');
      assert.equal(legacy.origin, origin);
      assert.ok(/^[a-f0-9]{64}$/u.test(legacy.token), 'Expected an isolated QA credential');
      legacyScript = (await send('Page.addScriptToEvaluateOnNewDocument', {
        source: 'if(location.origin===' + JSON.stringify(origin) + ')localStorage.setItem("bamt.session",' + JSON.stringify(legacy.token) + ');',
      })).identifier;
    }
    await dimensions(390);
    await send('Page.navigate', { url: origin + '/' });
    await until(() => present('#menu [data-menu-id]'), 'home menu');
    if (mode === 'nlp-benchmark') {
      const samples = [];
      for (const [label,width,rate] of [['desktop-cold',1440,1],['desktop-reload',1440,1],['mobile-reload',390,4]]) {
        if (samples.length) {
          await send('Page.reload');
          await until(async () => await present('#menu [data-menu-id]')
            && await run("document.readyState==='complete' && !performance.getEntriesByName('bamt-nlp:meal').length"), label);
        }
        await dimensions(width);
        await send('Emulation.setCPUThrottlingRate',{ rate });
        const timing = await run(`(async()=>{
          const {analyzeNlp}=await import('/nlp-client.mjs');
          const start=performance.now();
          const cold=await analyzeNlp('쇠질을 하고 돌아와서 든든하게 먹고 싶어','meal');
          const firstMs=performance.now()-start;
          const status=performance.getEntriesByName('bamt-nlp:meal').at(-1)?.detail?.status;
          const group=async text=>{
            let total=0, frames=0, longestFrameGap=0, last=performance.now();
            let frame=requestAnimationFrame(function watch(now){frames++;longestFrameGap=Math.max(longestFrameGap,now-last);last=now;frame=requestAnimationFrame(watch)});
            for(let count=0;count<24;count++){
              const start=performance.now();
              await analyzeNlp(text,'meal');
              total+=performance.now()-start;
              if(count%4===0) await new Promise(resolve=>requestAnimationFrame(resolve));
            }
            cancelAnimationFrame(frame);
            return {avgMs:total/24,frames,longestFrameGap};
          };
          const one=await group('늦은 끼니라 한입 두입 정도면 돼요');
          const mixed=await group('운동은 하고 있지만 퇴근 직후에는 많이 먹고 싶지 않아, 튀긴 음식도 빼 주세요');
          return {firstMs,status,labels:cold?.labels,one,mixed};
        })()`);
        assert.ok(['semantic','uncertain'].includes(timing.status), label + ' model actually runs');
        let workerHeap = null;
        try { if (workerSession) workerHeap = await send('Runtime.getHeapUsage',{},workerSession); }
        catch { /* This Chrome target may not expose the worker heap. */ }
        samples.push({ label,width,rate,...timing,workerHeap });
      }
      const asset = '/assets/nlp/potion-ko-i8-73908c3.bin';
      const source = await fetch(origin + asset);
      assert.ok(source.ok);
      const report = {origin,browser:metadata.Browser,asset,modelBytes:(await source.arrayBuffer()).byteLength,
        cacheControl:source.headers.get('cache-control'),samples,otherOrigins:[...otherOrigins]};
      assert.deepEqual(report.otherOrigins,[]);
      await writeFile(join(output,'result.json'),JSON.stringify(report,null,2)+'\n','utf8');
      console.log(JSON.stringify(report));
      return;
    }
    assert.equal(await run("document.querySelectorAll('#menu [data-menu-id]').length"), 6);
    const initial = await until(() => own(), 'guest data');
    if (nlpRun) {
      assert.equal(catalog.aiAvailable, false, 'External inference is disabled');
      assert.ok(!(await run("performance.getEntriesByType('resource').some(r=>r.name.includes('/assets/nlp/') || /nlp-(runtime|intents|worker)/.test(r.name))")), 'Home loads without model assets');
    }
    if (legacy) {
      assert.equal(initial.profile.mealDesign.goal, legacy.goal);
      assert.equal(initial.profile.commuteMinutes, legacy.commuteMinutes);
      assert.strictEqual(initial.subscription.status, 'active');
      assert.deepEqual(initial.profile.preferences.allergens, ['땅콩']);
      await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: legacyScript });
    } else {
      assert.equal(initial.subscription, null);
      assert.equal(initial.orders.length, 0);
    }

    await navigate('shifts', '#parse-form');
    if (purposeRun) {
      assert.ok(catalog.foods.length >= 200, 'Expanded food catalog');
      await change('#natural-input', '야간 2일하고 5일 휴무야');
      await submit('#parse-form');
      await until(() => present('dialog[open] #parse-modal'), 'reported shift wording as preview');
      const draft = JSON.parse((await send('Network.getResponseBody', {requestId:recentResponses.get('/api/parse')})).body);
      assert.deepEqual(draft.pattern.cycle.map(item => item.kind), ['night','night','off','off','off','off','off']);
      await capture('reported-phrase-390');
      await click('dialog [data-action=dialog-close]');
    }
    const phrase = '나 밤에 4일 일하고 이틀씩 쉬어. 저녁 여덟 시에 들어가서 아침 일곱 시에 나와.';
    await change('#natural-input', phrase);
    if (catalog.aiAvailable && await present('#parse-form [data-action=ai-consent][data-id=yes]')) await click('#parse-form [data-action=ai-consent][data-id=yes]');
    await submit('#parse-form');
    await until(() => present('dialog[open] #parse-modal'), 'conversational shift preview');
    await recordNlp('first shift','shift');
    const shiftBody = JSON.parse((await send('Network.getResponseBody', {
      requestId: recentResponses.get('/api/parse'),
    })).body);
    assert.equal(await value('#parse-modal [name=cycleStart]'), '20:00');
    assert.equal(await value('#parse-modal [name=cycleEnd]'), '07:00');
    assert.equal(await run("document.querySelectorAll('#parse-modal .cycle-row.is-off').length"), 2);
    assert.deepEqual((await own()).pattern, initial.pattern);
    await capture('shift-preview-390');
    await submit('#parse-modal');
    const shifted = await until(async () => {
      const current = await own();
      return current.pattern.cycle[0].start === '20:00' && current;
    }, 'saved shift edit');
    assert.deepEqual(shifted.pattern.cycle.map(item => item.kind), ['night','night','night','night','off','off']);
    await until(async () => !(await present('dialog[open]')), 'finished shift save');
    let semanticShift;
    if (nlpRun && !forceFallback && !purposeRun) {
      await change('#natural-input', '사흘 일하고 이틀 쉬어요. 아침 일찍 현장에 갔다가 오후 일찍 와요.');
      await submit('#parse-form');
      await until(() => present('dialog[open] #parse-modal'), 'semantic shift preview');
      await recordNlp('semantic shift','shift');
      semanticShift = JSON.parse((await send('Network.getResponseBody', {
        requestId: recentResponses.get('/api/parse'),
      })).body);
      assert.equal(semanticShift.modelStatus, 'hybrid');
      assert.deepEqual(semanticShift.pattern.cycle.map(item => item.kind), ['day','day','day','off','off']);
      assert.deepEqual((await own()).pattern, shifted.pattern);
      await capture('semantic-shift-390');
      await click('dialog [data-action=dialog-close]');
    }

    await navigate('meals', '#meal-design-form');
    if (purposeRun) {
      assert.ok(await run("document.querySelector('#meal-design-form').innerText.includes('어떤 식단을 원하시나요?')"));
      assert.equal(await present('#weekly-meals img'), false);
      await capture('purpose-input-390', '#meal-design-form');
    }
    if (!legacy) {
      await click("#meal-design-form [name=allergyStatus][value=specified]");
      await click("#meal-design-form [name=allergens][value='땅콩']");
    }
    const state = async (message, goal, accepts = design => design.goal === goal) => {
      await change('#meal-state-input', message);
      if (catalog.aiAvailable && await present('#meal-design-form [data-action=ai-consent][data-id=yes]')) await click('#meal-design-form [data-action=ai-consent][data-id=yes]');
      await submit('#meal-design-form');
      const updated = await until(async () => {
        const account = await own();
        return account.profile.mealDesign && accepts(account.profile.mealDesign) && account;
      }, goal + ' saved');
      if (message) await recordNlp(goal,'meal');
      const first = currentMeals(updated)[0];
      assert.ok(first, 'First planned delivery');
      const includedNames = selectedParts(first).map(part => part.name);
      await until(() => run('(function(){const week=document.querySelector("#weekly-meals");return ' +
        JSON.stringify(includedNames) + '.every(name=>week.innerText.includes(name));})()'), goal + ' visible in the weekly cards');
      assert.deepEqual(updated.profile.preferences.allergens, ['땅콩']);
      assert.deepEqual(updated.pattern, shifted.pattern);
      await capture(goal + '-390', '#weekly-meals');
      return updated;
    };
    const light = await state('가볍게 먹고 싶어요', 'light');
    const protein = await state('운동하고 있어서 단백질을 충분히 먹고 싶어요', 'protein');
    const lightWeek = accountWeek(light, catalog.foods);
    const proteinWeek = accountWeek(protein, catalog.foods);
    assert.notDeepEqual(lightWeek.slots.map(item => item.ids), proteinWeek.slots.map(item => item.ids));
    assert.ok(lightWeek.averageKcal < proteinWeek.averageKcal, 'Light meal must average fewer calories');
    assert.ok(lightWeek.averageProtein < proteinWeek.averageProtein, 'Training meal must average more protein');
    for (const week of [lightWeek, proteinWeek]) {
      assert.equal(week.distinctMeals, week.slots.length);
      assert.ok(week.repeatMains <= 1, 'Main dish variety across the week');
    }
    const newIds = new Set(catalog.foods.filter(food => food.image === null).map(food => food.id));
    assert.ok([...lightWeek.slots, ...proteinWeek.slots].some(slot => slot.ids.some(id => newIds.has(id))),
      'At least one expanded catalog component must be selected');
    let purpose;
    if (purposeRun) {
      const diet = await state('요즘 다이어트를 하고 있어', 'diet');
      const bulk = await state('요즘 벌크업을 하고 있어', 'bulk');
      const dietWeek = accountWeek(diet, catalog.foods);
      const bulkWeek = accountWeek(bulk, catalog.foods);
      assert.ok(bulkWeek.averageKcal >= dietWeek.averageKcal * 1.25);
      assert.ok(bulkWeek.averageWeight > dietWeek.averageWeight);
      assert.ok(bulkWeek.averageCarbs > dietWeek.averageCarbs);
      assert.ok(bulkWeek.averageProtein > dietWeek.averageProtein);
      assert.notDeepEqual(bulkWeek.slots.map(item => item.portions), dietWeek.slots.map(item => item.portions));
      await send('Page.reload');
      await until(() => present('#weekly-meals [data-action=design-detail]'), 'bulk persists');
      assert.deepEqual(accountWeek(await own(), catalog.foods), bulkWeek);
      assert.equal(await present('#weekly-meals img'), false);
      const detail = '#weekly-meals [data-action=design-detail]';
      await click(detail);
      await until(() => present('dialog[open] [data-nutrient=weight]'), 'portion details');
      assert.equal(await present('dialog[open] img'), false);
      await capture('portion-detail-390');
      await click('dialog [data-action=dialog-close]');
      const combined = await state('다이어트 중인데 단백질은 충분히 챙기고 싶고 생선은 빼줘.', 'diet-combined',
        d => d.goal === 'diet' && d.conditions.avoidIngredients.includes('생선'));
      assert.equal(combined.profile.mealDesign.conditions.protein, 'high');
      purpose = { diet: dietWeek, bulk: bulkWeek, combined: accountWeek(combined, catalog.foods) };
      await state('운동하고 있어서 단백질을 충분히 먹고 싶어요', 'protein');
    }
    await send('Page.reload');
    await until(() => present('#weekly-meals [data-action=design-detail]'), 'weekly display after refresh');
    const reread = await own();
    assert.deepEqual(accountWeek(reread, catalog.foods), proteinWeek);
    for (const width of [320, 390, 1440]) {
      await dimensions(width);
      assert.ok(await run('document.documentElement.scrollWidth<=innerWidth+1'), width + ' weekly width');
      await capture('week-' + width, '#weekly-meals');
    }
    await dimensions(390);

    if (!legacy) {
      await navigate('subscription', '#subscription-form');
      await click('#subscription-form [value=post]');
      await click('#subscription-form [name=consent]');
      await submit('#subscription-form');
      await until(async () => (await own()).subscription?.status === 'active', 'mock subscription stored');
    }
    await navigate('deliveries', '[data-action=design-detail]');
    const booked = await own();
    const order = booked.orders.find(item => item.status === 'planned' && item.design &&
      selectedParts(item).some(food => food.category === 'side' && food.nutrition.kcal > 0));
    assert.ok(order, 'Active delivery containing an editable side');
    assert.ok(order.receiveAt > order.cutoffAt);
    const receiptDay = new Date(Date.parse(order.receiveAt) + 9 * 3_600_000).toISOString().slice(0, 10);
    const nextWorkDay = new Date(Date.parse(order.id.slice(0, 10)) + 86_400_000).toISOString().slice(0, 10);
    assert.equal(receiptDay, nextWorkDay, 'Night-shift receipt occurs the next day KST');
    const side = selectedParts(order).find(food => food.category === 'side' && food.nutrition.kcal > 0);
    const details = '[data-action=design-detail][data-id="' + order.id + '"]';
    const exclude = 'dialog [data-action=exclude-food][data-id="' + side.foodId + '"]';
    const restore = 'dialog [data-action=restore-food][data-id="' + side.foodId + '"]';
    await click(details);
    await until(() => present(exclude), 'eligible side action');
    await click(exclude);
    await until(() => present(restore), 'side removed from order');
    const excluded = (await own()).orders.find(item => item.id === order.id);
    assert.equal(excluded.receiveAt, order.receiveAt);
    assert.deepEqual(excluded.design.packing, order.design.packing.filter(food => food.foodId !== side.foodId));
    assert.ok(Math.abs(excluded.design.totals.kcal - roundMetric(order.design.totals.kcal - side.nutrition.kcal)) <= .100001);
    if (purposeRun) assert.equal(excluded.design.totals.weight, order.design.totals.weight - side.servingGrams);
    await send('Page.reload');
    await until(() => present(details), 'saved delivery after refresh');
    await click(details);
    await until(() => present(restore), 'excluded side still editable after refresh');
    assert.deepEqual((await own()).orders.find(item => item.id === order.id), excluded);
    await capture('exclusion-390');
    await click(restore);
    await until(() => present(exclude), 'side can be restored');
    const restored = (await own()).orders.find(item => item.id === order.id);
    assert.deepEqual(restored.design.packing, order.design.packing);
    assert.deepEqual(restored.design.totals, order.design.totals);

    await click('dialog [data-action=dialog-close]');
    await navigate('meals', '#meal-design-form');
    const mild = await state('매운 음식이나 자극적인 음식은 피하고 싶어요', 'mild',
      design => design.conditions?.spice === 'mild');
    const mildWeek = accountWeek(mild, catalog.foods);
    const byId = new Map(catalog.foods.map(food => [food.id, food]));
    assert.ok(mildWeek.slots.every(slot => slot.ids.every(id => byId.get(id).spicy === 0)));
    const balanced = await state('', 'balanced');
    assert.equal(balanced.profile.mealDesign.modelStatus, 'not_needed');
    assert.equal(balanced.profile.mealDesign.conditions.protein, 'regular');
    assert.deepEqual(balanced.profile.preferences.allergens, ['땅콩']);
    assert.deepEqual(balanced.pattern, shifted.pattern);
    let semanticWeek;
    if (nlpRun && !forceFallback && !purposeRun) {
      const semantic = await state('오늘 사이클 훈련했으니 근육 반찬을 챙겨 줘', 'semantic-protein',
        design => design.modelStatus === 'hybrid' && design.conditions.protein === 'high');
      semanticWeek = accountWeek(semantic, catalog.foods);
      assert.ok(semanticWeek.averageProtein > lightWeek.averageProtein);
    }

    const isolation = await run('(async function(){const invited=await fetch("/api/sessions",{method:"POST"});const {token}=await invited.json();const headers={authorization:"Bearer "+token};const r=await fetch("/api/account",{headers});const reply=await r.json();const attempt=await fetch(' + JSON.stringify('/api/orders/' + order.id) +
      ',{method:"PATCH",headers:{...headers,"content-type":"application/json"},body:' + JSON.stringify(JSON.stringify({ action: 'exclude-food', foodId: side.foodId })) + '});return {orders:reply.orders.length, crossAccountStatus:attempt.status}})()');
    assert.deepEqual(isolation, { orders: 0, crossAccountStatus: 404 });
    assert.deepEqual(errors, []);
    const unexpectedErrors = statuses.filter(item => item.status >= 400 && !(item.path === '/api/orders/:id' && item.status === 404));
    assert.deepEqual(unexpectedErrors, []);

    if (nlpRun) {
      assert.deepEqual([...otherOrigins], [], 'No request traffic to external origins');
      if (forceFallback) {
        assert.ok(nlpTimings.length >= 4 && nlpTimings.every(item => item.status === 'fallback'));
        assert.equal(shiftBody.modelStatus, 'rules');
        assert.equal(protein.profile.mealDesign.modelStatus, 'rules');
      } else assert.ok(nlpTimings.some(item => item.status === 'semantic'), 'Real browser semantic inference must run');
    }
    const report = { origin, browser: metadata.Browser, mode, widths: [320, 390, 1440], catalog: catalog.foods.length,
      aiAvailable: catalog.aiAvailable, models: { shift: shiftBody.modelStatus,
        light: light.profile.mealDesign.modelStatus, protein: protein.profile.mealDesign.modelStatus,
        mild: mild.profile.mealDesign.modelStatus, balanced: balanced.profile.mealDesign.modelStatus },
      shift: { cycle: shifted.pattern.cycle, receipt: order.receiveAt }, light: lightWeek, protein: proteinWeek,
      mild: mildWeek, balanced: accountWeek(balanced, catalog.foods),
      exclusion: { id: side.foodId, kcalBefore: order.design.totals.kcal, kcalAfter: excluded.design.totals.kcal, persisted: true, restored: true },
      newDishUsed: true,
      reload: true, oldAccount: Boolean(legacy), isolation, statuses, ...(purposeRun && {purpose}),
      ...(nlpRun && { forceFallback, nlpTimings, semanticShift, semanticWeek, otherOrigins:[...otherOrigins] }) };
    await writeFile(join(output, 'result.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify(report));
  } finally {
    socket?.close();
    if (chrome?.exitCode === null) chrome.kill();
    if (server?.exitCode === null) server.kill();
  }
}

if (mode === 'seed-legacy') await seedLegacyGuest();
else await checkBrowser();
