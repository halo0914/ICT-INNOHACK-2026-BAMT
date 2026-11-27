import { templates, koreaDate, addDays, generateSchedule } from './schedule.mjs';
import { assignMeals, recommend } from './recommend.mjs';
import { mergeMealDesign, parseMealIntent, updateMealExclusions } from './meal-design.mjs';
import { assignModularOrders, modularAllergyWarning, modularChoiceError, modularPlanSummary, modularWeeklyPlan } from './meal-orders.mjs';

const BAMT_PLANS = [
  { id: 'post', name: '퇴근 식단 구독', price: 89000, phases: ['post'] },
  { id: 'both', name: '퇴근·출근 통합 구독', price: 159000, phases: ['post', 'pre'] }
];
const BAMT_KINDS = ['night', 'day', 'evening', 'off'];
const BAMT_TIME = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
const BAMT_ADDRESS_LENGTHS = { label: 24, base: 120, detail: 120, instructions: 240 };
const BAMT_PICKUP_DISCOUNT = 1500;
const BAMT_RETAINED_ORDER_STATES = new Set(['ready', 'locked', 'completed', 'skipped']);

class BamtProblem extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const bamtProblem = (status, code, message) => { throw new BamtProblem(status, code, message); };
const bamtInvalid = message => bamtProblem(400, 'invalid_input', message);
const bamtObject = item => item !== null && typeof item === 'object' && !Array.isArray(item);

function bamtDateCode(value) {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function bamtDefaultAccount(now) {
  return {
    profile: {
      areaId: 'busan-gangseo', mode: 'home', pickupId: '', commuteMinutes: 35, receiveAfter: '', sleepAt: '',
      deliveryAddress: null,
      preferences: { likes: [], avoids: [], allergens: [], allergyStatus: 'unset', protein: 'any', portion: 'any', sodium: 'any', goal: 'any', budget: null }
    },
    pattern: { templateId: 'fixed-night', startDate: koreaDate(now), cycle: templates[0].cycle, overrides: {} },
    subscription: null, orders: []
  };
}

function bamtList(value) {
  if (!Array.isArray(value) || value.length > 15 || value.some(item => typeof item !== 'string'
      || !/^[가-힣a-zA-Z0-9\s-]{1,24}$/u.test(item) || !item.trim())) {
    bamtInvalid('식재료는 이름만 최대 15개 입력해 주세요.');
  }
  return [...new Set(value.map(item => item.trim()))];
}

function bamtPreferencePatch(previous, values) {
  if (!bamtObject(values)) bamtInvalid('음식 선호를 확인해 주세요.');
  const next = { ...previous };
  for (const key of ['likes', 'avoids', 'allergens']) if (key in values) next[key] = bamtList(values[key]);
  if ('allergyStatus' in values) {
    if (!['unset', 'none', 'specified'].includes(values.allergyStatus)
      || (values.allergyStatus === 'specified') !== Boolean(next.allergens?.length)) {
      bamtInvalid('알레르기 설정과 식재료 목록을 확인해 주세요.');
    }
    next.allergyStatus = values.allergyStatus;
  } else if ('allergens' in values) {
    next.allergyStatus = next.allergens.length ? 'specified' : previous.allergyStatus === 'none' ? 'none' : 'unset';
  }
  const fields = { protein: ['any', 'high'], portion: ['any', 'light', 'regular'],
    sodium: ['any', 'low'], goal: ['any', 'light', 'balanced'] };
  for (const [key, choices] of Object.entries(fields)) {
    if (!(key in values)) continue;
    if (!choices.includes(values[key])) bamtInvalid('식사 선호 선택값을 확인해 주세요.');
    next[key] = values[key];
  }
  if ('budget' in values) {
    const budget = values.budget;
    if (budget !== null && (!Number.isInteger(budget) || budget < 1000 || budget > 50000)) bamtInvalid('한 끼 예산은 1,000~50,000원 범위입니다.');
    next.budget = budget;
  }
  return next;
}

function bamtDeliveryAddress(value) {
  if (value === null) return null;
  if (!bamtObject(value) || Object.keys(value).some(field => !Object.hasOwn(BAMT_ADDRESS_LENGTHS, field))) {
    bamtInvalid('배송지 입력을 확인해 주세요.');
  }
  const address = {};
  for (const [field, limit] of Object.entries(BAMT_ADDRESS_LENGTHS)) {
    const required = field === 'base' || field === 'label';
    const raw = Object.hasOwn(value, field) ? value[field] : '';
    if (typeof raw !== 'string' || raw.length > limit || /[\p{Cc}\p{Cf}]/u.test(raw.replace(/[\t\r\n]/gu, ' '))) {
      bamtInvalid('배송지 입력을 확인해 주세요.');
    }
    address[field] = raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
    if (required && !address[field]) bamtInvalid('배송지 명칭과 기본 주소를 입력해 주세요.');
  }
  return address;
}

function bamtProfilePatch(previous, values, catalog) {
  if (!bamtObject(values)) bamtInvalid('수령 설정을 확인해 주세요.');
  const profile = { ...previous };
  if ('areaId' in values) {
    const region = catalog.areas.find(area => area.id === values.areaId);
    if (!region) bamtInvalid('목록에서 생활권을 선택해 주세요.');
    if (profile.areaId !== region.id) profile.pickupId = '';
    profile.areaId = region.id;
  }
  if ('mode' in values) {
    if (!['home', 'pickup'].includes(values.mode)) bamtInvalid('수령 방식을 선택해 주세요.');
    profile.mode = values.mode;
  }
  if ('pickupId' in values) profile.pickupId = values.pickupId;
  if (profile.mode === 'home') profile.pickupId = '';
  const pickups = catalog.areas.find(area => area.id === profile.areaId)?.pickups ?? [];
  if (profile.pickupId !== '' && !pickups.some(pickup => pickup.id === profile.pickupId)) bamtInvalid('해당 생활권의 수령 후보지를 선택해 주세요.');
  if ('deliveryAddress' in values) profile.deliveryAddress = bamtDeliveryAddress(values.deliveryAddress);
  if ('commuteMinutes' in values) {
    if (!Number.isInteger(values.commuteMinutes) || values.commuteMinutes < 0 || values.commuteMinutes > 180) bamtInvalid('통근 시간은 0~180분 범위입니다.');
    profile.commuteMinutes = values.commuteMinutes;
  }
  for (const key of ['receiveAfter', 'sleepAt']) {
    if (!(key in values)) continue;
    if (values[key] !== '' && (typeof values[key] !== 'string' || !BAMT_TIME.test(values[key]))) bamtInvalid('수령·수면 시간을 24시간 형식으로 입력해 주세요.');
    profile[key] = values[key];
  }
  if ('preferences' in values) profile.preferences = bamtPreferencePatch(profile.preferences, values.preferences);
  return profile;
}

function bamtShift(value) {
  if (!bamtObject(value) || !BAMT_KINDS.includes(value.kind)) bamtInvalid('근무 유형을 확인해 주세요.');
  if (value.kind === 'off') return { kind: 'off' };
  const valid = clock => typeof clock === 'string' && BAMT_TIME.test(clock);
  if (!valid(value.start) || !valid(value.end) || value.start === value.end) bamtInvalid('서로 다른 출근 시간과 퇴근 시간을 입력해 주세요.');
  return { kind: value.kind, start: value.start, end: value.end };
}

function bamtPatternPatch(previous, values) {
  if (!bamtObject(values)) bamtInvalid('근무 설정을 확인해 주세요.');
  const pattern = { ...previous };
  if ('startDate' in values) {
    if (!bamtDateCode(values.startDate)) bamtInvalid('유효한 근무 시작일을 선택해 주세요.');
    pattern.startDate = values.startDate;
  }
  if ('templateId' in values) {
    // The removed demo option (V10 L2) is read as a custom schedule so saved accounts keep working.
    const templateId = values.templateId === 'late-night-demo' ? 'custom' : values.templateId;
    const template = templates.find(item => item.id === templateId);
    if (!template) bamtInvalid('근무 유형을 선택해 주세요.');
    const previousId = previous.templateId === 'late-night-demo' ? 'custom' : previous.templateId;
    pattern.templateId = template.id;
    if (template.id !== previousId && !('cycle' in values)) pattern.cycle = template.cycle;
  }
  if ('cycle' in values) {
    if (!Array.isArray(values.cycle) || values.cycle.length < 1 || values.cycle.length > 30) bamtInvalid('근무 주기는 1~30일 범위입니다.');
    pattern.cycle = values.cycle.map(bamtShift);
  }
  if ('overrides' in values) {
    if (!bamtObject(values.overrides)) bamtInvalid('날짜별 근무 예외를 확인해 주세요.');
    const overrides = { ...previous.overrides };
    for (const [date, value] of Object.entries(values.overrides)) {
      if (!bamtDateCode(date)) bamtInvalid('근무를 변경할 날짜가 올바르지 않습니다.');
      if (value === null) delete overrides[date];
      else overrides[date] = bamtShift(value);
    }
    if (Object.keys(overrides).length > 120) bamtInvalid('날짜별 근무 예외는 최대 120개까지 저장됩니다.');
    pattern.overrides = overrides;
  }
  return pattern;
}

export function patchBamtAccount(account, patch, catalog) {
  return { ...account,
    profile: 'profile' in patch ? bamtProfilePatch(account.profile, patch.profile, catalog) : account.profile,
    pattern: 'pattern' in patch ? bamtPatternPatch(account.pattern, patch.pattern) : account.pattern
  };
}

function bamtPlan(account) { return BAMT_PLANS.find(plan => plan.id === account.subscription?.planId) ?? BAMT_PLANS[0]; }
function bamtArea(account, catalog) { return catalog.areas.find(area => area.id === account.profile.areaId); }
function bamtPricing(plan, account, catalog) {
  const { mode, pickupId } = account.profile;
  const area = bamtArea(account, catalog);
  const hasPickup = mode === 'pickup' && area?.eligible
    && area.pickups?.some(pickup => pickup.candidate === true && pickup.id === pickupId);
  const pickupDiscount = hasPickup ? BAMT_PICKUP_DISCOUNT : 0;
  return { baseAmount: plan.price, pickupDiscount, amount: plan.price - pickupDiscount };
}

function bamtRawSchedule(account, catalog, now, days, fromDate) {
  return generateSchedule({ pattern: account.pattern, profile: account.profile,
    area: bamtArea(account, catalog), plan: bamtPlan(account), fromDate, days, now });
}
function bamtForecast(account, catalog, now, days, fromDate = koreaDate(now)) {
  const schedule = bamtRawSchedule(account, catalog, now, days, fromDate);
  if (account.profile.mealDesign) return assignModularOrders(schedule, account, catalog, false, now);
  return assignMeals(schedule, catalog.meals, account.profile);
}
function bamtEnableMealDesign(account) {
  if (account.profile.mealDesign) return account;
  return { ...account, profile: { ...account.profile, mealDesign: parseMealIntent('') } };
}
function bamtSetMealDesign(account, input, analysis, now, requestedAt) {
  const preferences = bamtPreferencePatch(account.profile.preferences, Object.fromEntries(
    ['likes','allergens','allergyStatus'].filter(key => Object.hasOwn(input,key)).map(key => [key,input[key]])));
  if (!analysis) return account;
  const { mealDesign: old, mealDesignHistory, mealDraft, ...profile } = account.profile;
  if (old?.requestedAt > requestedAt) bamtProblem(409, 'newer_meal_design', '더 최근에 입력한 식단이 이미 저장됐어요. 다시 확인해 주세요.');
  const history = [...(mealDesignHistory ?? [])];
  if (old?.appliedAt) history.push({ revision: old.revision, recordedAt: old.appliedAt });
  return { ...account, profile: { ...profile, preferences, mealDesignHistory: history.slice(-8),
    mealDesign: { ...(input.reset === true ? mergeMealDesign(null, analysis) : mergeMealDesign(old, analysis)),
      revision: (old?.revision ?? 0) + 1, appliedAt: new Date(now).toISOString(), requestedAt } } };
}
function bamtAtTime(order, now) {
  if (order.status !== 'planned' && order.status !== 'locked') return order;
  if (Date.parse(order.receiveAt) <= now) return { ...order, status: 'ready' };
  return Date.parse(order.cutoffAt) <= now ? { ...order, status: 'locked' } : order;
}

function bamtReconcile(account, catalog, now, refreshMenus = false, days = 30) {
  const active = account.subscription?.status === 'active';
  if (!active && !account.orders.length) return account;
  const current = koreaDate(now);
  const priorDate = addDays(current, -1);
  const schedule = [...bamtRawSchedule(account, catalog, now, 1, priorDate), ...bamtRawSchedule(account, catalog, now, days, current)];
  const old = new Map(account.orders.map(order => [order.id, bamtAtTime(order, now)]));
  const retained = [...old.values()].filter(order => BAMT_RETAINED_ORDER_STATES.has(order.status));
  const preferred = new Map([...old].filter(([, order]) => order.status === 'planned' && (!refreshMenus || order.manual)));
  const next = account.profile.mealDesign
    ? assignModularOrders(schedule, account, catalog, refreshMenus, now)
    : assignMeals(schedule, catalog.meals, account.profile, { now, retained, preferred });
  const { areaId, mode, pickupId, deliveryAddress } = account.profile;
  const receipt = { areaId, mode, pickupId, ...(mode === 'home' && deliveryAddress && { deliveryAddress }) };
  const rows = active ? next.flatMap(work => work.deliveries.filter(item => (item.mealId || item.design) && item.receiveAt
    && Date.parse(item.cutoffAt) > now).map(item => ({ ...item, workDate: work.workDate, status: 'planned', receipt }))) : [];
  const unavailable = new Map(next.flatMap(work => work.deliveries.filter(order => order.status === 'unavailable').map(order => [order.id, order.reason])));
  const candidates = new Map(rows.map(row => [row.id, row]));
  for (const [id, value] of old) {
    if (BAMT_RETAINED_ORDER_STATES.has(value.status)) { candidates.set(id, value); continue; }
    const nextOrder = candidates.get(id);
    if (!nextOrder) {
      candidates.set(id, value.status === 'cancelled' ? value : { ...value, status: 'cancelled',
        reason: active ? unavailable.get(id) ?? '근무일 또는 수령 조건이 변경됐어요.' : '구독 상태가 변경됐어요.' });
    }
  }
  return { ...account, orders: [...candidates.values()].sort((a, b) => a.receiveAt.localeCompare(b.receiveAt) || a.id.localeCompare(b.id)) };
}

function bamtWeekForecast(account, catalog, now) {
  return bamtForecast(account, catalog, now, 9, addDays(koreaDate(now), -1));
}

function bamtWeekly(account, catalog, now, orders = account.orders, forecast = bamtWeekForecast(account, catalog, now)) {
  return modularWeeklyPlan(forecast, orders, now,
    ['active', 'paused'].includes(account.subscription?.status));
}

function bamtStoreMealDraft(account, catalog, now) {
  if (['active', 'paused'].includes(account.subscription?.status)) return account;
  const deliveries = bamtWeekly(account, catalog, now).flatMap(day => day.deliveries)
    .filter(item => item.status === 'planned' && item.design).map(({ id, design }) => ({ id, design }));
  return { ...account, profile: { ...account.profile, mealDraft: { revision: account.profile.mealDesign.revision, deliveries } } };
}

function bamtCalendarOrders(forecast, visibleOrders) {
  const orders = new Map(visibleOrders.map(order => [order.id, order]));
  const orderDates = new Map();
  for (const order of visibleOrders) {
    if (!orderDates.has(order.workDate)) orderDates.set(order.workDate, []);
    orderDates.get(order.workDate).push(order);
  }
  return forecast.map(work => {
    const deliveryIds = new Set(work.deliveries.map(item => item.id));
    const pastOrders = (orderDates.get(work.workDate) ?? []).filter(order => !deliveryIds.has(order.id));
    return { ...work, deliveries: [...work.deliveries.map(item => orders.get(item.id) ?? item), ...pastOrders] };
  });
}

function bamtCalendar(account, catalog, now, month) {
  const start = `${month}-01`;
  if (!bamtDateCode(start)) bamtInvalid('달력을 조회할 연도와 월을 확인해 주세요.');
  const last = new Date(start + 'T00:00:00Z');
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const days = last.getUTCDate();
  const forecast = bamtRawSchedule(account, catalog, now, Math.min(days, 30), start);
  if (days === 31) forecast.push(...bamtRawSchedule(account, catalog, now, 1, addDays(start, 30)));
  const orders = account.orders.map(order => bamtAtTime(order, now));
  const rows = bamtCalendarOrders(forecast, orders).map(row => ({ ...row, deliveries: row.deliveries.map(
    ({ id, phase, receiveAt, cutoffAt, status, reason, lateSimulation }) => ({ id, phase, receiveAt, cutoffAt, status, reason, lateSimulation })) }));
  return { month, rows };
}

// Locked orders keep their delivery time. When the current schedule would put that delivery at a different
// time (or nowhere), the order is in conflict and the user is told before and after saving.
function bamtScheduleConflicts(account, catalog, now) {
  return account.orders.filter(order => order.status === 'locked' && order.receiveAt && order.workDate).flatMap(order => {
    const slot = bamtRawSchedule(account, catalog, now, 1, order.workDate)
      .flatMap(work => work.deliveries).find(delivery => delivery.id === order.id);
    const expectedAt = slot?.receiveAt ?? null;
    return expectedAt === order.receiveAt ? [] : [{ id: order.id, workDate: order.workDate, phase: order.phase,
      receiveAt: order.receiveAt, expectedAt, reason: expectedAt ? null : slot?.reason ?? '바뀐 근무에서는 이 수령 일정이 없어요.' }];
  });
}

function bamtView(account, catalog, now, days, phase, previousWeek) {
  const weekForecast = bamtWeekForecast(account, catalog, now);
  const weekRows = new Map(weekForecast.map(work => [work.workDate, work]));
  const forecast = account.profile.mealDesign ? bamtRawSchedule(account, catalog, now, days).map(work => weekRows.get(work.workDate) ?? work)
    : bamtForecast(account, catalog, now, days);
  const preferences = account.profile.preferences;
  const conflicts = new Map(bamtScheduleConflicts(account, catalog, now).map(conflict => [conflict.id, conflict]));
  const visibleOrders = account.orders.map(order => {
    const mealSafetyNote = modularAllergyWarning(order, catalog.meals, preferences);
    const conflict = conflicts.get(order.id);
    const scheduleConflict = conflict && { expectedAt: conflict.expectedAt, reason: conflict.reason };
    return mealSafetyNote || scheduleConflict ? { ...order, ...(mealSafetyNote && { mealSafetyNote }),
      ...(scheduleConflict && { scheduleConflict }) } : order;
  });
  const schedule = bamtCalendarOrders(forecast, visibleOrders);
  const { mealDraft, ...publicProfile } = account.profile;
  const profile = { ...publicProfile, deliveryAddress: publicProfile.deliveryAddress ?? null, preferences: { ...preferences,
    allergyStatus: preferences.allergyStatus ?? (preferences.allergens?.length ? 'specified' : 'unset') } };
  const weekly = bamtWeekly(account, catalog, now, visibleOrders, weekForecast);
  const subscription = ['active', 'paused'].includes(account.subscription?.status)
    ? { ...account.subscription, nextPricing: bamtPricing(bamtPlan(account), account, catalog) }
    : account.subscription;
  return { ...account, profile, subscription, orders: visibleOrders, schedule, weekly, mealPlanSummary: modularPlanSummary(weekly, account, previousWeek),
    recommendations: recommend(catalog.meals, account.profile, phase) };
}

function bamtChangeOrder(account, id, input, catalog, now) {
  const order = account.orders.find(item => item.id === id);
  if (!order) bamtProblem(404, 'not_found', '배송 일정을 찾을 수 없어요.');
  const action = input.action;
  if (!['skip', 'restore', 'change', 'complete', 'exclude-food', 'restore-food'].includes(action)) bamtInvalid('배송 변경을 선택해 주세요.');
  const editable = Date.parse(order.cutoffAt) > now;
  let next;
  if (['exclude-food', 'restore-food'].includes(action)) {
    if (!editable || order.status !== 'planned') bamtProblem(409, 'order_locked', '변경 마감이 지난 도시락은 수정할 수 없어요.');
    const part = order.design?.parts.find(item => item.foodId === input.foodId);
    if (!part || !['side', 'soup'].includes(part.category)) bamtProblem(422, 'component_not_removable', '이 도시락에 담긴 반찬이나 국을 선택해 주세요.');
    const removed = new Set(order.design.excludedIds);
    if (action === 'restore-food' && removed.has(part.foodId)) {
      const reason = modularChoiceError(order, account, catalog, part.foodId);
      if (reason) bamtProblem(422, 'component_unavailable', reason);
      removed.delete(part.foodId);
    }
    if (action === 'exclude-food') removed.add(part.foodId);
    next = { ...order, design: { ...updateMealExclusions(order.design, [...removed]), customized: true } };
  } else if (action === 'complete' && order.status === 'ready') next = { ...order, status: 'completed' };
  else if (action === 'skip' && order.status === 'planned' && editable) next = { ...order, status: 'skipped' };
  else if (action === 'restore' && order.status === 'skipped' && editable && account.subscription?.status === 'active') {
    next = { ...order, status: 'planned' };
    const reconciled = bamtReconcile({ ...account, orders: account.orders.map(item => item.id === id ? next : item) }, catalog, now);
    if (reconciled.orders.find(item => item.id === id)?.status === 'planned') return reconciled;
    bamtProblem(409, 'order_unavailable', '현재 설정에서는 이 배송을 다시 예약할 수 없어요.');
  } else if (action === 'change' && order.status === 'planned' && editable && !order.design) {
    const chosen = catalog.meals.find(meal => meal.id === input.mealId);
    const allocated = account.orders.filter(item => item.id !== id && item.mealId === input.mealId
      && ['planned', 'locked'].includes(item.status)).length;
    const allowed = recommend(catalog.meals, account.profile, order.phase).some(item => item.mealId === input.mealId);
    if (!allowed || allocated >= chosen.stock) bamtProblem(422, 'meal_unavailable', '선호·재고·수령 지역 조건을 충족하는 메뉴를 선택해 주세요.');
    next = { ...order, mealId: input.mealId, manual: true };
  } else bamtProblem(409, 'order_locked', '배송 변경 마감이 지났거나 현재 상태에서 변경할 수 없어요.');
  return { ...account, orders: account.orders.map(item => item.id === id ? next : item) };
}
