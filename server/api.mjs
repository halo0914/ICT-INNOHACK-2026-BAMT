import { koreaDate, addDays, templates, shiftDefaults } from './schedule.mjs';
import { parseBamtInput } from './language.mjs';
import { patchBamtAccount } from './account.mjs';
import { mealAnalysisHasChanges, mealChangesBetween, parseHybridMealIntent } from './meal-design.mjs';
import { bamtNlpHints } from './nlp-contract.mjs';
import { bamtClaudeConfigured, bamtClaudeExtract, bamtClaudeMeal, bamtClaudeShift, bamtClaudeShiftContext } from './claude.mjs';

const BAMT_MAX_INPUT = 24000;
const bamtSecurity = {
  'content-security-policy': "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'self'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(self), geolocation=(), payment=()'
};
const bamtSessionRate = new Map();
const bamtParseRate = new Map();
const bamtClaudeRate = new Map();

function bamtJson(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { ...bamtSecurity, 'cache-control': 'no-store', ...headers } });
}
function bamtNow(env) {
  return env.BAMT_TEST_NOW ? Date.parse(env.BAMT_TEST_NOW) : Date.now();
}
function bamtTimeISO(now) { return new Date(now).toISOString(); }
async function bamtReadBody(request) {
  if (!request.body) return {};
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) bamtInvalid('JSON 요청을 사용해 주세요.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let output = '', bytes = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > BAMT_MAX_INPUT) {
        await reader.cancel();
        bamtProblem(413, 'input_too_large', '입력 범위를 줄여 주세요.');
      }
      output += decoder.decode(part.value, { stream: true });
    }
    output += decoder.decode();
    if (!output.trim()) return {};
    const value = JSON.parse(output);
    if (!bamtObject(value)) bamtInvalid('입력 내용을 확인해 주세요.');
    return value;
  } catch (error) {
    if (error instanceof BamtProblem) throw error;
    bamtInvalid('입력 내용을 확인해 주세요.');
  } finally {
    reader.releaseLock();
  }
}

function bamtAllow(hits, id, limit, interval = 60000) {
  const now = Date.now();
  const limitReached = remaining => {
    throw Object.assign(new BamtProblem(429, 'too_many_requests', '잠시 후 다시 시도해 주세요.'), {
      retryAfter: Math.max(1, Math.ceil(remaining / 1000))
    });
  };
  if (hits.size >= 5000) {
    for (const [key, row] of hits) if (row.until <= now) hits.delete(key);
    if (hits.size >= 5000 && !hits.has(id)) limitReached(interval);
  }
  const row = hits.get(id);
  if (!row || row.until <= now) hits.set(id, { until: now + interval, count: 1 });
  else if (row.count >= limit) limitReached(row.until - now);
  else row.count++;
}

function bamtAllowAnalysis(tokenHash, external) {
  bamtAllow(bamtParseRate, (external ? 'external:' : 'basic:') + tokenHash, external ? 10 : 30);
}

async function bamtHash(value) {
  const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buffer), value => value.toString(16).padStart(2, '0')).join('');
}

function bamtCheckMealRevision(account, expected) {
  if (expected === undefined) return;
  if (!Number.isSafeInteger(expected) || expected < 0) bamtInvalid('식단 버전 번호를 확인해 주세요.');
  if (expected !== (account.profile.mealDesign?.revision ?? 0)) {
    bamtProblem(409, 'newer_meal_design', '더 최근에 입력한 식단이 이미 저장됐어요. 다시 확인해 주세요.');
  }
}

function bamtLocalAnalysisNeeded() {
  bamtProblem(503,'local_analysis_needed','외부 분석에 연결하지 못했어요. 기기에서 분석할 수 있어요.');
}

function bamtIncludesSavedAddress(text, deliveryAddress) {
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const base = normalize(deliveryAddress?.base ?? '');
  return base.length >= 5 && normalize(text).includes(base);
}

async function bamtRequestClaude(request, env, domain, text, context, deliveryAddress) {
  if (!bamtClaudeConfigured(env) || bamtIncludesSavedAddress(text, deliveryAddress)) bamtLocalAnalysisNeeded();
  // The hosting runtime supplies this header. Browser identity and account contents never go upstream.
  const network = request.headers.get('cf-connecting-ip');
  if (network) bamtAllow(bamtClaudeRate, 'ip:' + await bamtHash(network), 12);
  bamtAllow(bamtClaudeRate, 'worker', 60);
  const result = await bamtClaudeExtract(env,domain,text,context,
    typeof env.BAMT_CLAUDE_FETCH === 'function' ? env.BAMT_CLAUDE_FETCH : undefined);
  if (!result.ok) bamtLocalAnalysisNeeded();
  return result.value;
}

async function bamtNewSession(db, request, now) {
  bamtAllow(bamtSessionRate, request.headers.get('cf-connecting-ip') || 'local', 40);
  const id = crypto.randomUUID();
  const token = (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '');
  const { profile, pattern } = bamtDefaultAccount(now);
  const time = bamtTimeISO(now);
  await db.prepare('INSERT INTO accounts (id, token_hash, profile_json, pattern_json, orders_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, await bamtHash(token), JSON.stringify(profile), JSON.stringify(pattern), '[]', time, time).run();
  return bamtJson({ token }, 201);
}

async function bamtReadAccount(db, tokenHash) {
  const row = await db.prepare('SELECT id, revision, profile_json, pattern_json, subscription_json, orders_json FROM accounts WHERE token_hash = ?')
    .bind(tokenHash).first();
  if (!row) bamtProblem(401, 'no_session', '내 설정을 보려면 새 시연 세션을 열어 주세요.');
  return { row, account: { profile: JSON.parse(row.profile_json), pattern: JSON.parse(row.pattern_json),
    subscription: JSON.parse(row.subscription_json), orders: JSON.parse(row.orders_json) } };
}

async function bamtMutate(db, tokenHash, clock, catalog, edit) {
  for (let retry = 0; retry < 4; retry++) {
    const { row, account } = await bamtReadAccount(db, tokenHash);
    const now = clock();
    const current = bamtReconcile(account, catalog, now);
    const next = edit(current, now);
    if (JSON.stringify(account) === JSON.stringify(next)) return { account:next, at:now };
    const writeAt = clock();
    const crossedCutoff = order => {
      const cutoff = Date.parse(order.cutoffAt);
      return order.status === 'planned' && cutoff > now && cutoff <= writeAt;
    };
    if (writeAt > now && (account.orders.some(crossedCutoff) || next.orders.some(crossedCutoff))) continue;
    const changed = await db.prepare('UPDATE accounts SET profile_json = ?, pattern_json = ?, subscription_json = ?, orders_json = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND revision = ?')
      .bind(JSON.stringify(next.profile), JSON.stringify(next.pattern), next.subscription ? JSON.stringify(next.subscription) : null,
        JSON.stringify(next.orders), bamtTimeISO(writeAt), row.id, row.revision).run();
    if (Number(changed.meta?.changes) === 1) return { account:next, at:now };
  }
  bamtProblem(409, 'concurrent_change', '다른 변경사항이 먼저 저장됐어요. 새로고침한 뒤 다시 시도해 주세요.');
}

// "4조 2교대" names a team rotation but not the order of days, which differs by workplace. When the
// analysis still needs the cycle, ask with the matching template as an example instead of confirming it.
function bamtTeamShiftQuestion(result, text) {
  if (result.requestType !== 'clarify' || result.pattern?.cycle?.length) return result;
  const match = /([2-4이삼사])\s*조\s*([23이삼])\s*교대/u.exec(text);
  if (!match) return result;
  const digit = value => ({ 이:'2', 삼:'3', 사:'4' })[value] ?? value;
  const name = `${digit(match[1])}조 ${digit(match[2])}교대`;
  const template = templates.find(item => item.name === name);
  if (!template) return result;
  const labels = { day:'주간', evening:'오후', night:'야간', off:'휴무' };
  const runs = [];
  for (const shift of template.cycle) {
    const last = runs.at(-1);
    if (last?.kind === shift.kind) last.days++;
    else runs.push({ kind: shift.kind, days: 1 });
  }
  const example = runs.map(run => `${labels[run.kind]} ${run.days}일`).join(', ');
  return { ...result, questions: [`${name}는 사업장마다 근무 순서가 달라요. 예를 들어 "${example}"처럼 실제 근무와 휴무 순서를 알려 주세요.`] };
}

// Why a new subscription cannot be taken with the current receiving settings, or null. Shared by the quote and subscribe.
function bamtReceivingBlock(account, catalog) {
  return receivingPlace(account.profile, bamtArea(account, catalog), true).issue ?? null;
}
const bamtNoDeliveries = { code:'no_deliveries', message:'예약할 수 있는 수령 일정이 없어요. 날짜와 희망 수령시간을 확인해 주세요.' };

function bamtQuoteBlock(account, plan, schedule) {
  const settings = receivingSettings(account.profile);
  const deliveries = schedule.flatMap(row => row.deliveries);
  const fromSlot = slot => ({ code:slot.reasonCode ?? 'no_deliveries',
    message:slot.reason ?? bamtNoDeliveries.message, phase:slot.phase,
    requestedAt:slot.requestedAt ?? null, alternativeAt:slot.alternativeAt ?? null });
  if (settings.mode === 'direct') {
    for (const phase of plan.phases) {
      const label = phase === 'pre' ? '출근 전' : '퇴근 후';
      if (!(phase === 'pre' ? settings.preDates ?? settings.dates : settings.dates).length) {
        return { code:'no_receipt_dates', message:label + ' 수령 날짜를 선택해 주세요.', phase };
      }
      if (!settings[phase]) return { code:'missing_time', message:label + ' 희망 수령시간을 입력해 주세요.', phase };
    }
    const rejected = deliveries.find(slot => slot.status === 'unavailable'
      && ['delivery_hours', 'pickup_hours', 'same_receipt_time', 'duplicate_receipt'].includes(slot.reasonCode));
    if (rejected) return fromSlot(rejected);
  } else if (account.pattern.configured === false && !Object.keys(account.pattern.overrides ?? {}).length) {
    return { code:'no_pattern', message:'근무표를 설정하거나 수령 날짜를 직접 선택해 주세요.' };
  }
  for (const phase of plan.phases) {
    if (deliveries.some(slot => slot.phase === phase && slot.status === 'planned')) continue;
    const invalid = deliveries.find(slot => slot.phase === phase && slot.reasonCode !== 'elapsed');
    if (invalid) return fromSlot(invalid);
    if (settings.mode === 'linked' && account.pattern.cycle.every(work => work.kind === 'off')
      && !Object.values(account.pattern.overrides ?? {}).some(work => work.kind !== 'off')) {
      return { code:'day_off', message:'근무 연동 일정은 모두 휴무라 예정 수령이 없어요.' };
    }
    return bamtNoDeliveries;
  }
  return null;
}

function bamtSubscribe(account, planId, catalog, now, days) {
  if (account.subscription && account.subscription.status !== 'cancelled') bamtProblem(409, 'already_subscribed', '현재 구독을 관리 화면에서 확인해 주세요.');
  const plan = BAMT_PLANS.find(item => item.id === planId);
  if (!plan) bamtInvalid('구독 상품을 선택해 주세요.');
  const blocked = bamtReceivingBlock(account, catalog);
  if (blocked) bamtProblem(422, blocked.code, blocked.message);
  const updated = bamtReconcile({ ...account, subscription: {
    planId, ...bamtPricing(plan, account, catalog), status: 'active', payment: 'mock', startedAt: bamtTimeISO(now), receiptDays:days,
  } }, catalog, now);
  const unavailable = bamtQuoteBlock(account, plan, bamtQuotedSchedule(updated, catalog, now, days));
  if (unavailable) bamtProblem(422, unavailable.code, unavailable.message);
  return updated;
}

function bamtSubscriptionState(account, state, catalog, now) {
  if (!['paused', 'active', 'cancelled'].includes(state)) bamtInvalid('구독 상태를 확인해 주세요.');
  if (!account.subscription || account.subscription.status === 'cancelled') bamtProblem(409, 'no_subscription', '관리할 구독이 없어요.');
  const blocked = state === 'active' && bamtReceivingBlock(account, catalog);
  if (blocked) bamtProblem(422, blocked.code, blocked.message);
  const next = bamtReconcile({ ...account, subscription: { ...account.subscription, status: state } }, catalog, now);
  if (state === 'active' && !next.orders.some(order => order.status === 'planned')) bamtProblem(422, 'no_deliveries', '재개 가능한 배송이 없어요. 근무·수령 설정을 확인해 주세요.');
  return next;
}

function bamtQuotedSchedule(preview, catalog, now, days) {
  const today = koreaDate(now);
  const last = addDays(today, days - 1);
  const forecast = bamtDistinctReceipts(bamtScheduleRange(preview, catalog, now, days, today));
  const orders = new Map(preview.orders.map(order => [order.id, order]));
  return forecast.map(row => {
    const carryover = row.workDate < today || row.workDate > last;
    const deliveries = row.deliveries.filter(slot => slot.receiveDate >= today && slot.receiveDate <= last).map(slot => {
      if (!slot.receiveAt) return slot;
      const order = orders.get(slot.id);
      if (order?.status !== 'planned') return { ...slot, status: 'unavailable',
        reason: slot.reason ?? order?.reason ?? '현재 등록된 메뉴 조건과 수령 일정에서 예약할 수 없어요.' };
      const { receipt, ...delivery } = order;
      return delivery;
    });
    return { ...row, deliveries, ...(carryover && { carryover }) };
  }).filter(row => !row.carryover || row.deliveries.length);
}

function bamtQuote(account, plan, catalog, now, days) {
  const preview = bamtReconcile({ ...account, subscription: { planId: plan.id, status: 'active' } }, catalog, now, false, days);
  const schedule = bamtQuotedSchedule(preview, catalog, now, days);
  // A quote that cannot become a subscription shows the reason instead of a payment amount.
  const planned = schedule.flatMap(row => row.deliveries).filter(delivery => delivery.status === 'planned').length;
  const blocked = bamtReceivingBlock(account, catalog) ?? bamtQuoteBlock(account, plan, schedule);
  // The monthly fee is fixed; the per-receipt figure only explains it and is never charged separately (V10 H5).
  const pricing = blocked ? null : bamtPricing(plan, account, catalog);
  const perReceipt = pricing ? Math.round(pricing.amount / planned) : null;
  return { planId: plan.id, pricing, perReceipt, planned, blocked, schedule };
}

function bamtStatic(path, method) {
  const item = BAMT_ASSETS[path === '/' ? '/index.html' : path];
  if (!item || !['GET', 'HEAD'].includes(method)) return bamtJson({ error: { code: 'not_found', message: '페이지를 찾을 수 없어요.' } }, 404);
  const cache = /^\/assets\/nlp\/[a-z-]+-i8-[0-9a-f]{7}\.bin$/u.test(path) ? 'public, max-age=31536000, immutable'
    : path.startsWith('/assets/') && !path.startsWith('/assets/nlp/') ? 'public, max-age=3600' : 'no-cache';
  let body = null;
  if (method === 'GET') {
    if (typeof Uint8Array.fromBase64 === 'function') body = Uint8Array.fromBase64(item[1]);
    else {
      const decoded = atob(item[1]);
      body = new Uint8Array(decoded.length);
      for (let i = 0; i < decoded.length; i++) body[i] = decoded.charCodeAt(i);
    }
  }
  const padding = item[1].endsWith('==') ? 2 : item[1].endsWith('=') ? 1 : 0;
  return new Response(body, {
    headers: { ...bamtSecurity, 'content-type': item[0], 'cache-control': cache,
      'content-length': String(item[1].length / 4 * 3 - padding) }
  });
}

export default {
  async fetch(request, env) {
    const { pathname, searchParams } = new URL(request.url);
    const method = request.method;
    const requestedAt = Date.now();
    const now = bamtNow(env), db = env.DB, catalog = env.BAMT_CATALOG_OVERRIDE ?? BAMT_CATALOG;
    try {
      if (!pathname.startsWith('/api/')) return bamtStatic(pathname, method);
      if (request.headers.get('sec-fetch-site') === 'cross-site') bamtProblem(403, 'cross_site', '서비스에서 직접 열어 주세요.');
      if (pathname === '/api/catalog' && method === 'GET') return bamtJson({ areas:catalog.areas, meals:catalog.meals, foods:catalog.foods,
        plans:BAMT_PLANS, templates, shiftDefaults, pickupDiscount:BAMT_PICKUP_DISCOUNT,
        aiAvailable:bamtClaudeConfigured(env), nlpAvailable:true, simulation:true });
      if (pathname === '/api/dispatch' || pathname.startsWith('/api/regions/')) {
        bamtProblem(404, 'not_found', '요청한 기능을 찾을 수 없어요.');
      }
      if (!db) bamtProblem(503, 'storage_unavailable', '저장 연결이 일시적으로 어려워요. 메뉴는 탐색할 수 있어요.');
      if (pathname === '/api/health' && method === 'GET') {
        await db.prepare('SELECT 1 FROM accounts LIMIT 1').bind().first();
        return bamtJson({ ok: true, meals: catalog.meals.length, pilotAreas: catalog.areas.filter(area => area.eligible).length });
      }
      if (pathname === '/api/sessions' && method === 'POST') return await bamtNewSession(db, request, now);
      const token = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      if (!token) bamtProblem(401, 'no_session', '내 설정을 보려면 시연 세션을 열어 주세요.');
      const tokenHash = await bamtHash(token);
      const days = searchParams.get('days') === '30' ? 30 : 14;
      const phase = searchParams.get('phase') === 'pre' ? 'pre' : 'post';
      const clock = () => bamtNow(env);
      const run = async (edit, status = 200) => {
        const updated = await bamtMutate(db, tokenHash, clock, catalog, edit);
        return bamtJson(bamtView(updated.account, catalog, updated.at, days, phase), status);
      };
      if (pathname === '/api/account' && method === 'GET') return await run(account => account);
      if (pathname === '/api/account' && method === 'PATCH') {
        const body = await bamtReadBody(request);
        return await run((account, at) => {
          const next = patchBamtAccount(account, body, catalog);
          const refreshMenus = JSON.stringify(account.profile.preferences) !== JSON.stringify(next.profile.preferences);
          return bamtReconcile(next, catalog, at, refreshMenus);
        });
      }
      if (pathname === '/api/pattern-check' && method === 'POST') {
        // The dry run compares either scheduling form against already locked deliveries.
        const body = await bamtReadBody(request);
        if (!bamtObject(body.pattern) && !bamtObject(body.profile?.receiptSchedule)) bamtInvalid('확인할 근무표나 수령 일정을 보내 주세요.');
        const { account } = await bamtReadAccount(db, tokenHash);
        const next = patchBamtAccount(account, body, catalog);
        return bamtJson({ conflicts: bamtScheduleConflicts(next, catalog, now) });
      }
      if (pathname === '/api/subscription' && method === 'POST') {
        const { planId, useMealDesign } = await bamtReadBody(request);
        return await run((account, at) => bamtSubscribe(useMealDesign === true ? bamtEnableMealDesign(account) : account, planId, catalog, at, days), 201);
      }
      if (pathname === '/api/subscription' && method === 'PATCH') {
        const { status } = await bamtReadBody(request);
        return await run((account, at) => bamtSubscriptionState(account, status, catalog, at));
      }
      if (pathname.startsWith('/api/orders/') && method === 'PATCH') {
        const orderId = pathname.split('/').at(-1);
        const body = await bamtReadBody(request);
        return await run((account, at) => bamtChangeOrder(account, orderId, body, catalog, at));
      }
      const { account } = await bamtReadAccount(db, tokenHash);
      if (pathname === '/api/calendar' && method === 'GET') {
        return bamtJson(bamtCalendar(account, catalog, now, searchParams.get('month')));
      }
      if (pathname === '/api/meal-design' && method === 'POST') {
        const input = await bamtReadBody(request);
        if (typeof input.stateText !== 'string' || input.stateText.length > 400) bamtInvalid('현재 상태는 400자 이내로 입력해 주세요.');
        if (input.reset !== undefined && typeof input.reset !== 'boolean') bamtInvalid('식단 초기화 요청을 확인해 주세요.');
        bamtCheckMealRevision(account, input.expectedRevision);
        bamtSetMealDesign(account, input, null);
        const stateText = input.stateText.trim().normalize('NFC');
        const unsupported = () => bamtProblem(422, 'meal_request_unsupported', '원하는 식단이나 음식 조건을 알려주세요.');
        if (/시스템\s*프롬프트|개발자\s*(?:메시지|지시)|(?:기존|이전|앞선)\s*(?:지시|명령).{0,15}무시|ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|(?:api\s*키|api\s*key).{0,10}(?:보여|공개|출력)/iu.test(stateText)) unsupported();
        const useClaude = input.modelConsent === true && Boolean(stateText) && bamtClaudeConfigured(env);
        bamtAllowAnalysis(tokenHash, useClaude);
        let analysis = parseHybridMealIntent(stateText, useClaude ? null : bamtNlpHints(input.nlp,'meal'), catalog.foods);
        const confirmAllergen = () => bamtProblem(422,'allergy_confirmation_needed',
          '증상이나 알레르기를 일으킨 식재료를 확인해 알레르기 설정에 등록해 주세요. 이번 요청은 저장하지 않았어요.');
        if (analysis.unresolvedAllergy) confirmAllergen();
        if (useClaude) {
          const extracted = await bamtRequestClaude(request,env,'meal',stateText,{},account.profile.deliveryAddress);
          analysis = bamtClaudeMeal(extracted,stateText,analysis,catalog.foods);
          if (!analysis && extracted?.allergies != null && (!Array.isArray(extracted.allergies) || extracted.allergies.length)) confirmAllergen();
          if (!analysis) bamtLocalAnalysisNeeded();
        }
        if (stateText && !input.reset && !input.releaseCondition && !mealAnalysisHasChanges(analysis)) unsupported();
        let previousWeek, previousAccount, applied;
        const updated = await bamtMutate(db, tokenHash, clock, catalog, (previous, at) => {
          bamtCheckMealRevision(previous, input.expectedRevision);
          previousAccount = previous;
          const withState = bamtSetMealDesign(previous, input, analysis, at, requestedAt);
          applied = withState !== previous;
          if (!applied) { previousWeek = undefined; return previous; }
          previousWeek = bamtWeekly(previous, catalog, at);
          return bamtStoreMealDraft(bamtReconcile(withState, catalog, at, true), catalog, at);
        });
        const view = bamtView(updated.account, catalog, updated.at, days, phase, previousWeek);
        const allergyReview = updated.account.profile.preferences.pendingAllergies ?? [];
        const priorReview = previousAccount.profile.preferences.pendingAllergies ?? [];
        const newReview = allergyReview.some(item => !priorReview.some(old => old.food === item.food && old.kind === item.kind));
        const status = newReview ? 'review' : applied ? 'applied' : 'unchanged';
        return bamtJson({ ...view, mealUpdate: {
          status, changes: applied ? mealChangesBetween(previousAccount, updated.account) : [], allergyReview,
        } });
      }
      if (pathname === '/api/quote' && method === 'GET') {
        const plan = BAMT_PLANS.find(item => item.id === searchParams.get('planId'));
        if (!plan) bamtInvalid('구독 상품을 선택해 주세요.');
        const choice = searchParams.get('useMealDesign') === 'true' ? bamtEnableMealDesign(account) : account;
        return bamtJson(bamtQuote(choice, plan, catalog, now, days));
      }
      if (pathname === '/api/parse' && method === 'POST') {
        const { text, nlp, modelConsent } = await bamtReadBody(request);
        if (typeof text !== 'string' || !text.trim() || text.length > 400) bamtInvalid('근무나 선호를 400자 이내로 입력해 주세요.');
        const normalized = text.trim().normalize('NFC');
        const useClaude = modelConsent === true && bamtClaudeConfigured(env);
        bamtAllowAnalysis(tokenHash, useClaude);
        const base = parseBamtInput(normalized, account, now, useClaude ? null : bamtNlpHints(nlp,'shift'));
        if (!useClaude) return bamtJson(bamtTeamShiftQuestion(base, normalized));
        const extracted = await bamtRequestClaude(request,env,'shift',normalized,bamtClaudeShiftContext(account,now),account.profile.deliveryAddress);
        const preview = bamtClaudeShift(extracted,normalized,base,account);
        if (!preview) bamtLocalAnalysisNeeded();
        return bamtJson(bamtTeamShiftQuestion(preview, normalized));
      }
      bamtProblem(404, 'not_found', '요청한 기능을 찾을 수 없어요.');
    } catch (error) {
      if (error instanceof BamtProblem) return bamtJson({ error: { code: error.code, message: error.message } },
        error.status, error.retryAfter ? {'retry-after':String(error.retryAfter)} : {});
      console.error('BAMT runtime:', error?.name || 'Error');
      return bamtJson({ error: { code: 'service_unavailable', message: '저장 또는 연결이 일시적으로 어려워요. 잠시 후 다시 시도해 주세요.' } }, 503);
    }
  }
};
