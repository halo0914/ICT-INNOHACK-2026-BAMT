import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const chromePath = process.env.BAMT_CHROME || 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe';
const output = resolve('.local', 'production-qa', 'browser', /msedge/i.test(chromePath) ? 'edge' : 'chrome');
await mkdir(output, { recursive: true });
const fixture = await mkdtemp(join(output, 'guest-'));
const server = spawn(process.execPath, ['server/local.mjs'], { windowsHide: true, env: {
  ...process.env, PORT: '0', BAMT_DB: join(fixture, 'guest.sqlite'), ANTHROPIC_API_KEY: '', BAMT_CLAUDE_DISABLED: '1',
} });
let origin, chrome, socket;
server.stdout.on('data', chunk => { origin ||= /BAMT (http:\/\/127\.0\.0\.1:\d+)/.exec(String(chunk))?.[1]; });
server.stderr.on('data', chunk => process.stderr.write(chunk));
const errors = [];
const observedActions = new Set();
const observedForms = new Set();

async function until(condition, label, limit = 120) {
  for (let retry = 0; retry < limit; retry++) {
    const result = await condition();
    if (result) return result;
    await delay(50);
  }
  throw new Error('UI did not reach ' + label);
}
try {
  await until(() => origin, 'isolated server');
  const profile = join(fixture, 'chrome');
  chrome = spawn(chromePath, [
    '--headless','--incognito','--remote-debugging-port=0','--user-data-dir=' + profile,
    '--no-first-run','--disable-extensions','--disable-background-networking','about:blank',
  ], { windowsHide: true, stdio:'ignore' });
  const port = await until(async () => {
    const file = await readFile(join(profile, 'DevToolsActivePort'),'utf8').catch(() => '');
    return /^\d+/.exec(file)?.[0];
  }, 'Chrome debugging');
  const endpoint = 'http://127.0.0.1:' + port;
  const [metadata, pages] = await Promise.all(['version','list'].map(async path =>
    (await fetch(endpoint + '/json/' + path)).json()));
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  const pending = new Map();
  let callId = 0;
  socket.addEventListener('message', ({data}) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    const callback = pending.get(message.id);
    if (!callback) return;
    pending.delete(message.id);
    if (message.error) callback.reject(new Error(message.error.message));
    else callback.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++callId;
    pending.set(id,{resolve,reject});
    socket.send(JSON.stringify({id,method,params}));
  });
  async function js(expression) {
    const result = await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }
  const selected = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const exists = selector => js('Boolean(' + selected(selector) + ')');
  const value = selector => js(selected(selector) + '?.value');
  const currentPage = route => ({
    home:'.home-hero', shifts:'#pattern-form', meals:'#meal-design-form',
    subscription:'#receiving-form', deliveries:'.page-head', profile:'.page-head', analytics:'#dispatch-form',
  }[route] ?? '.page-head');
  async function click(selector) {
    const position = await until(() => js('(() => { const el=' + selected(selector)
      + '; if (!el || el.disabled) return null; el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});'
      + 'const rect=el.getBoundingClientRect(); const x=Math.round(rect.left+rect.width/2),y=Math.round(rect.top+rect.height/2);'
      + 'return el.contains(document.elementFromPoint(x,y)) ? {x,y,action:el.dataset.action,form:el.form?.id} : null; })()'), selector);
    if(position.action) observedActions.add(position.action);
    if(position.form) observedForms.add(position.form);
    const point={x:position.x,y:position.y,button:'left',clickCount:1};
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...point});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point});
  }
  async function nav(route) {
    if (route === 'analytics') {
      await nav('subscription');
      await click('main a[href="#analytics"]');
    } else {
      const nav = await js('getComputedStyle(document.getElementById("mobile-nav")).display!=="none"') ? '#mobile-nav' : '.top-nav';
      await click(nav + ' a[href="#' + route + '"]');
    }
    await until(() => js('location.hash==="#' + route + '" || (' + JSON.stringify(route) + '==="home" && !location.hash)'),route);
    if(route !== 'analytics') await until(() => js('document.querySelector("#mobile-nav a[aria-current=page]")?.getAttribute("href")==='
      + JSON.stringify('#' + route)),route + ' nav selection');
    await until(() => exists(currentPage(route)),route + ' layout');
  }
  async function change(selector,next) {
    await js('(() => { const el=' + selected(selector) + '; el.value=' + JSON.stringify(next)
      + '; el.dispatchEvent(new Event("input",{bubbles:true})); el.dispatchEvent(new Event("change",{bubbles:true})); })()');
  }
  async function key(name) {
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:name,code:name,windowsVirtualKeyCode:({Escape:27,Tab:9,Enter:13})[name]});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:name,code:name,windowsVirtualKeyCode:({Escape:27,Tab:9,Enter:13})[name]});
  }
  async function viewport(width) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:width<768?844:1000,mobile:width<768,deviceScaleFactor:1});
  }
  async function capture(name) {
    const result=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(join(output,name+'.png'),Buffer.from(result.data,'base64'));
  }
  const getAccount = () => js('(async()=>{const r=await fetch("/api/account",{headers:{authorization:"Bearer "+localStorage.getItem("bamt.session")}});const a=await r.json();return {overrides:a.pattern.overrides,first:a.pattern.cycle[0],commute:a.profile.commuteMinutes,subscription:a.subscription?.status,orders:(a.orders??[]).map(o=>({id:o.id,status:o.status}))};})()');
  async function delayRequest(method,path) {
    await js('(() => {const next=window.fetch.bind(window);window.__qaIntercepted=false;window.fetch=async (input,init) => {'
      + 'const url=new URL(input,location.href);if(url.pathname===' + JSON.stringify(path) + '&&(init?.method??"GET")===' + JSON.stringify(method)
      + '){window.__qaIntercepted=true;window.fetch=next;await new Promise(resolve=>{window.__qaRelease=resolve;});}return next(input,init);};})()');
  }
  await send('Page.enable');
  await send('Runtime.enable');
  await viewport(390);
  await send('Page.navigate',{url:origin});
  await until(() => exists('#menu [data-action=meal-detail]'),'loaded guest home');
  assert.ok(await js('Boolean(localStorage.getItem("bamt.session"))'));


  if(process.env.BAMT_QA_KEYBOARD_ONLY==='1') {
    await nav('shifts');
    await send('Page.reload');
    await until(()=>exists('#pattern-form'),'shift page reload for keyboard');
    await key('Tab');
    assert.ok(await js('document.activeElement.classList.contains("skip-link")'),'Tab finds the skip link first');
    await key('Enter');
    await delay(100);
    assert.ok(await js('location.hash==="#shifts" && document.activeElement.id==="main" && Boolean(document.querySelector("#pattern-form"))'),
      'activating the skip link must focus the shift content without changing route');
    console.log(JSON.stringify({browser:metadata.Browser,keyboardSkip:true,errors}));
    assert.deepEqual(errors,[]);
  }
  if(process.env.BAMT_QA_KEYBOARD_ONLY!=='1') {
  const red = [];
  async function regression(id, action) {
    try { await action(); }
    catch (error) { red.push({id,message:error.message}); }
    if (await exists('dialog[open]')) await key('Escape');
  }

  await regression('UI-RACE-01', async () => {
    await nav('shifts');
    await until(() => exists('[data-action=shift-day][aria-current=date]'),'current shift');
    const today=await js('document.querySelector("[data-action=shift-day][aria-current=date]").dataset.id');
    const day='[data-action=shift-day][data-id="'+today+'"]';
    await click(day);
    await change('#shift-exception-form [name=kind]','off');
    await delayRequest('PATCH','/api/account');
    await click('#shift-exception-form button[type=submit]');
    await until(() => js('window.__qaIntercepted'),'held date save');
    await key('Escape');
    await until(async () => !(await exists('dialog[open]')),'dismissed saved dialog');
    await click('#site-footer [data-action=photo-credits]');
    await until(() => exists('dialog[open]'),'photo credits');
    const newTitle=await js('document.querySelector("dialog[open] h2").textContent');
    await js('window.__qaRelease()');
    await until(async () => (await getAccount()).overrides?.[today]?.kind==='off','stored date exception');
    await until(() => js('document.getElementById("status").textContent.includes("선택한 날짜")'),'date save completion');
    assert.equal(await js('document.querySelector("dialog[open] h2")?.textContent'),newTitle,
      'a completed date save must not dismiss a subsequently opened credits dialog');
  });

  await regression('UI-RACE-02', async () => {
    await nav('subscription');
    await change('#receiving-form [name=commuteMinutes]','42');
    await delayRequest('PATCH','/api/account');
    await click('#receiving-form button[type=submit]');
    await until(() => js('window.__qaIntercepted'),'held receiving save');
    await nav('shifts');
    await change('#pattern-form [name=cycleStart]','22:13');
    assert.equal(await value('#pattern-form [name=cycleStart]'),'22:13');
    await js('window.__qaRelease()');
    await until(async () => (await getAccount()).commute===42,'stored receiving edit');
    await until(() => js('document.getElementById("status").textContent.includes("수령 조건")'),'receiving save completion');
    assert.equal(await value('#pattern-form [name=cycleStart]'),'22:13','a receiving save must not discard a newer shift draft');
  });

  await regression('UI-RACE-03', async () => {
    await nav('subscription');
    await delayRequest('GET','/api/dispatch');
    await click('main a[href="#analytics"]');
    await until(() => js('window.__qaIntercepted'),'held analytics read');
    await click('main details:has(#dispatch-form) summary');
    await change('#dispatch-form [name=originLat]','35.234');
    await js('window.__qaRelease()');
    await until(() => js('document.querySelector("main").innerText.includes("예상 거리 차이")'),'analytics loaded');
    assert.equal(await value('#dispatch-form [name=originLat]'),'35.234','analytics results must preserve an in-progress simulation input');
    assert.ok(await exists('main details[open]'), 'analytics results must preserve the expanded form');
  });



  await regression('UI-API-01', async () => {
    await nav('subscription');
    await change('#receiving-form [name=commuteMinutes]','56');
    await js('(() => {const prior=window.fetch.bind(window);window.fetch=(input,init)=>{'
      +'if(new URL(input,location.href).pathname!=="/api/account"||init?.method!=="PATCH")return prior(input,init);'
      +'window.fetch=prior;return Promise.resolve(new Response("connection reset by test proxy",{status:200,headers:{"content-type":"text/html"}}));};})()');
    await click('#receiving-form button[type=submit]');
    await until(() => js('!document.querySelector("#receiving-form button[type=submit]")?.disabled'),'failed receiving form returns control');
    assert.match(await js('document.querySelector("#receiving-form [data-form-error]")?.textContent'),/응답|저장하지 못/);
    assert.equal((await getAccount()).commute,42,'a malformed response never changes stored settings');
    assert.equal(await value('#receiving-form [name=commuteMinutes]'),'56','retryable input is retained');
  });

  await regression('UI-API-02', async () => {
    await send('Page.reload');
    await until(() => exists('#receiving-form button[type=submit]'),'reloaded receiving form');
    await change('#receiving-form [name=commuteMinutes]','57');
    await js('(() => {const priorFetch=window.fetch.bind(window);const priorTimeout=window.setTimeout.bind(window);window.__qaResetTimeout=()=>{window.setTimeout=priorTimeout;};'
      +'window.setTimeout=(fn,ms,...args)=>priorTimeout(fn,ms===20000?100:ms,...args);'
      +'window.fetch=(input,init)=>{if(new URL(input,location.href).pathname!=="/api/account"||init?.method!=="PATCH")return priorFetch(input,init);'
      +'window.fetch=priorFetch;return new Promise((resolve,reject)=>{window.__qaAbortRelease=()=>reject(new Error("test release"));'
      +'init?.signal?.addEventListener("abort",()=>reject(new DOMException("test timeout","AbortError")),{once:true});});};})()');
    await click('#receiving-form button[type=submit]');
    try {
      await until(() => js('document.querySelector("#receiving-form [data-form-error]")?.textContent.includes("늦")'),'timeout displayed and submit returns');
      assert.ok(await exists('#receiving-form button[type=submit]:not(:disabled)'));
      assert.equal(await value('#receiving-form [name=commuteMinutes]'),'57');
      assert.equal((await getAccount()).commute,42,'timeout does not fake a saved value');
    } finally {
      await js('window.__qaAbortRelease?.();window.__qaResetTimeout?.()');
    }
  });

  if (red.length) {
    await writeFile(join(output,'regressions.json'),JSON.stringify({browser:metadata.Browser,failures:red,errors},null,2));
    assert.deepEqual(red,[]);
  }


  async function orderLifecycle() {
    await nav('subscription');
    await click('#subscription-form label:has([name=planId][value=post])');
    await click('#subscription-form label:has([name=consent])');
    await click('#subscription-form button[type=submit]');
    await until(async () => (await getAccount()).subscription === 'active','mock subscription saved');
    await until(() => js('document.querySelector("main").innerText.includes("현재 이용 중")'),'mock subscription response rendered');
    await nav('deliveries');
    await click('[data-action=delivery-day]');
    await click('[data-action=show-all]');
    await until(()=>exists('[data-order-action=skip]'),'active mock order has a skip button');
    const plannedId=await js('document.querySelector("[data-order-action=skip]").dataset.id');
    assert.ok((await getAccount()).orders.some(order=>order.id===plannedId&&order.status==='planned'));
    const dismissal='[data-order-action=skip][data-id="'+plannedId+'"]';
    const restoration='[data-order-action=restore][data-id="'+plannedId+'"]';
    await click(dismissal);
    await click('#order-form button[type=submit]');
    await until(()=>exists(restoration),'order skip shown in UI');
    assert.equal((await getAccount()).orders.find(order=>order.id===plannedId)?.status,'skipped');
    await click(restoration);
    await click('#order-form button[type=submit]');
    await until(()=>exists(dismissal),'order restore shown in UI');
    assert.equal((await getAccount()).orders.find(order=>order.id===plannedId)?.status,'planned');
    await nav('profile');
    const steps=[['paused','일시정지'],['active','이용 중'],['cancelled','해지됨']];
    for(const [next,text] of steps) {
      await click('[data-action=sub-state][data-id="'+next+'"]');
      await click('#sub-status-form button[type=submit]');
      await until(()=>js('document.querySelector("main").innerText.includes('+JSON.stringify(text)+')'),'profile shows '+next);
      assert.equal((await getAccount()).subscription,next);
    }
    await send('Page.reload');
    await until(()=>js('document.querySelector("main")?.innerText.includes("해지됨")'),'cancelled subscription after reload');
    assert.equal((await getAccount()).subscription,'cancelled');
    return {checkout:true,deliveryDateFilter:true,skip:true,restore:true,paused:true,resumed:true,cancelledAfterReload:true};
  }

  if (process.env.BAMT_QA_REGRESSIONS_ONLY === '1') {
    console.log(JSON.stringify({browser:metadata.Browser,regressions:5,failures:red,errors}));
  } else if (process.env.BAMT_QA_LIFECYCLE_ONLY === '1') {
    const lifecycle=await orderLifecycle();
    console.log(JSON.stringify({browser:metadata.Browser,regressions:5,failures:red,errors,lifecycle,
      actionTypes:[...observedActions].sort(),forms:[...observedForms].sort()}));
  } else {
    const widths = [320,360,390,430,768,1024,1440,1920];
    const pagesToCheck = ['home','shifts','meals','subscription','deliveries','profile','analytics'];
    const checkedViewports=[];
    for (const width of widths) {
      await viewport(width);
      for (const route of pagesToCheck) {
        await nav(route);
        const layout = await js('({overflow:document.documentElement.scrollWidth-innerWidth,width:innerWidth})');
        assert.ok(layout.overflow <= 1, route+' overflows at '+width+'px by '+layout.overflow+'px');
        assert.equal(layout.width,width);
        checkedViewports.push([width,route]);
        if(route==='home') await capture('home-'+width);
      }
    }

    await nav('home');
    await nav('shifts');
    await nav('meals');
    await send('Runtime.evaluate',{expression:'history.back()'});
    await until(() => exists('#pattern-form'),'browser Back returns to shifts');
    await send('Runtime.evaluate',{expression:'history.forward()'});
    await until(() => exists('#meal-design-form'),'browser Forward returns to meals');

    await click('#meal-design-form [data-action=voice]');
    assert.ok(await exists('#voice-form'));
    await key('Escape');
    await until(async () => !(await exists('dialog[open]')),'cancel microphone consent');
    await js('window.SpeechRecognition = class { start(){this.onstart();this.onerror({error:"no-speech"});this.onend();} }');
    await click('#meal-design-form [data-action=voice]');
    await click('#voice-form button[type=submit]');
    assert.ok(await js('document.querySelector("#voice-status")?.textContent.includes("말소리가 들리지")'));
    await js('window.SpeechRecognition = class { start(){this.onstart();} stop(){this.onresult({results:[[{transcript:"야간 ".repeat(150)}]]});this.onend();} }');
    await click('#meal-design-form [data-action=voice]');
    await click('#voice-form button[type=submit]');
    assert.ok(await exists('#meal-design-form [data-action=voice][aria-pressed=true]'));
    await click('#meal-design-form [data-action=voice]');
    assert.equal((await value('#meal-state-input')).length,350);
    await change('#meal-state-input','긴 한국어 전사 뒤 사용자가 수정한 문장');
    assert.equal(await value('#meal-state-input'),'긴 한국어 전사 뒤 사용자가 수정한 문장');

    const seed=0x9c26f8f;
    let state=seed;
    const pick=max=> {
      state=(Math.imul(1664525,state)+1013904223)>>>0;
      return Math.floor(state/0x100000000*max);
    };
    const actions={
      home:async () => {
        const card = '#menu .meal-card:nth-child('+(1+pick(6))+') [data-action=meal-detail]';
        await click(card);
        assert.ok(await exists('dialog[open] .heating-label'));
        assert.ok(await js('document.querySelector("dialog[open]").scrollWidth<=document.querySelector("dialog[open]").clientWidth+1'));
        if(pick(2)) await key('Escape'); else await click('dialog[open] [data-action=dialog-close]');
        await until(async()=>!(await exists('dialog[open]')),'closed product details');
      },
      shifts:async () => {
        const initial = await js('document.querySelectorAll("#pattern-form [data-cycle-row]").length');
        await click('#pattern-form [data-action=cycle-add]');
        const rows = await js('document.querySelectorAll("#pattern-form [data-cycle-row]").length');
        assert.equal(rows,initial+1);
        await click('#pattern-form [data-cycle-row]:last-child [data-action=cycle-remove]');
        assert.equal(await js('document.querySelectorAll("#pattern-form [data-cycle-row]").length'),initial);
        const next = pick(2)?'next':'prev';
        const monthSelector='[data-calendar-month]';
        const before=await js(selected(monthSelector)+'?.textContent');
        await click('[data-action=calendar-'+next+']');
        assert.notEqual(await js(selected(monthSelector)+'?.textContent'),before);
      },
      meals:async () => {
        const choice=pick(4);
        await click('#meal-design-form [data-action=meal-state-example][data-id="'+choice+'"]');
        assert.ok((await value('#meal-state-input')).length > 0);
        await click('#meal-design-form label:has([name=allergyStatus][value=specified])');
        assert.ok(await exists('#meal-design-form [data-allergy-fields]:not([hidden])'));
        await click('#meal-design-form label:has([name=allergyStatus][value=none])');
        assert.ok(await exists('#meal-design-form [data-allergy-fields][hidden]'));
      },
      subscription:async () => {
        const plan=pick(2)?'post':'both';
        await click('#subscription-form label:has([name=planId][value='+plan+'])');
        assert.ok(await exists('#subscription-form [name=planId][value='+plan+']:checked'));
        const amount=plan==='post'?'89,000원':'159,000원';
        try {
          await until(()=>js('document.querySelector("[data-quote-total]")?.textContent.includes('+JSON.stringify(amount)+')'), 'updated receiving quote',400);
        } catch (error) {
          const state=await js('({notice:document.getElementById("quote-preview")?.innerText,requests:performance.getEntriesByType("resource")'
            + '.filter(entry=>new URL(entry.name).pathname==="/api/quote").slice(-3).map(entry=>({status:entry.responseStatus,ms:Math.round(entry.duration)}))})');
          throw new Error(error.message+' '+JSON.stringify(state));
        }
        assert.ok(await exists('#receiving-form [name=mode]'));
      },
      deliveries:async () => {
        await click('[data-action=days][data-id="14"]');
        await until(()=>exists('[data-action=days][data-id="14"][aria-pressed=true]'),'14-day schedule');
        await click('[data-action=days][data-id="30"]');
        await until(()=>exists('[data-action=days][data-id="30"][aria-pressed=true]'),'30-day schedule');
      },
      profile:async () => {
        await click('#site-footer [data-action=photo-credits]');
        assert.ok(await exists('dialog[open]'));
        assert.ok(await js('Array.from(document.querySelectorAll("dialog a[href]")).every(a=>a.origin===location.origin ? a.pathname==="/assets/fonts/NanumSquare-OFL.txt" : a.protocol==="https:"&&a.rel.includes("noopener"))'));
        await key('Escape');
        await until(async()=>!(await exists('dialog[open]')),'closed photo credits');
      },
      analytics:async () => {
        await click('main details:has(#dispatch-form) summary');
        assert.ok(await exists('main details[open] #dispatch-form'));
        await click('[data-action=analytics-retry]');
        await until(()=>exists('[data-analytics-results] .meta-list'),'recalculated standard dispatch');
        assert.ok(await exists('main details[open] #dispatch-form'));
        await click('main details:has(#dispatch-form) summary');
      },
    };
    const sequenced=[];
    const requested=Number(process.env.BAMT_QA_SEQUENCE_LIMIT)||100;
    assert.ok(Number.isInteger(requested)&&requested>=1&&requested<=100);
    for(let i=0;i<requested;i++) {
      const route=pagesToCheck[pick(pagesToCheck.length)];
      const width=widths[pick(widths.length)];
      try {
        await viewport(width);
        await nav(route);
        await actions[route]();
        sequenced.push({i,route,width,status:'PASS'});
      } catch(error) {
        sequenced.push({i,route,width,status:'FAIL',message:error.message});
        if(await exists('dialog[open]')) await key('Escape');
      }
    }
    const failedSequences=sequenced.filter(step=>step.status==='FAIL');
    await writeFile(join(output,requested===100?'sequences.json':'sequences-target-'+requested+'.json'),JSON.stringify({seed,sequenced},null,2));
    console.log(JSON.stringify({browser:metadata.Browser,checkedViewports:checkedViewports.length,seed,sequences:sequenced.length,
      passed:sequenced.length-failedSequences.length,firstFailure:failedSequences[0]}));
    const lifecycle=await orderLifecycle();
    const report = { browser:metadata.Browser, regressions:5, failures:red, errors, widths,
      checkedViewports:checkedViewports.length, seed, sequences:sequenced.length, failedSequences, lifecycle,
      actionTypes:[...observedActions].sort(), forms:[...observedForms].sort(),
      voiceChecks:['cancel permission modal','mock silence','mock stop and long transcript','edit transcript'],
      historyChecks:['back','forward'],
    };
    console.log(JSON.stringify(report));
    await writeFile(join(output,'regressions.json'),JSON.stringify(report,null,2));
    assert.deepEqual(red,[]);
    assert.equal(failedSequences.length,0,JSON.stringify(failedSequences));
  }
  assert.deepEqual(errors,[]);
  }
} finally {
  socket?.close();
  if (chrome?.exitCode === null) chrome.kill();
  if (server?.exitCode === null) server.kill();
}
