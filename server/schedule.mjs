const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const KST = 9 * 60 * MINUTE;
const CUTOFF_HOURS = 8;
const shiftKinds = new Set(['night', 'day', 'evening', 'off']);

const night = { kind: 'night', start: '19:00', end: '07:00' };
const day = { kind: 'day', start: '07:00', end: '19:00' };
const morning = { kind: 'day', start: '06:00', end: '14:00' };
const evening = { kind: 'evening', start: '14:00', end: '22:00' };
const late = { kind: 'night', start: '22:00', end: '06:00' };
const off = { kind: 'off' };

export const templates = [
  { id: 'fixed-night', name: '고정 야간근무', cycle: [night, night, night, night, off, off] },
  { id: 'two-two', name: '2조 2교대', cycle: [day, day, night, night, off, off] },
  { id: 'three-two', name: '3조 2교대', cycle: [day, day, off, night, night, off] },
  // Representative examples only; workplaces differ, so the UI asks the user to check days and times.
  { id: 'three-shift', name: '3교대 예시 (각 2일, 휴무 2일)', cycle: [morning, morning, evening, evening, late, late, off, off] },
  { id: 'four-two', name: '4조 2교대', cycle: [day, day, off, off, night, night, off, off] },
  { id: 'four-three', name: '4조 3교대', cycle: [morning, morning, evening, evening, late, late, off, off] },
  { id: 'custom', name: '직접 설정', cycle: [night, off] },
];

function asDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(value + 'T00:00:00.000Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms : NaN;
}

export function koreaDate(now = Date.now()) {
  return new Date(new Date(now).getTime() + KST).toISOString().slice(0, 10);
}

export function addDays(date, days) {
  return new Date(asDate(date) + days * DAY).toISOString().slice(0, 10);
}

function minutesOf(time) {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function atTime(date, time) {
  return asDate(date) - KST + minutesOf(time) * MINUTE;
}

function asIso(ms) {
  return new Date(ms).toISOString();
}

function rangesFor(window, desired) {
  const start = minutesOf(window?.start), end = minutesOf(window?.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return [];
  const date = koreaDate(desired);
  return [-1, 0, 1].map(offset => {
    const midnight = asDate(addDays(date, offset)) - KST;
    return [midnight + start * MINUTE, midnight + end * MINUTE + (end < start ? DAY : 0)];
  });
}

function chooseReceipt(window, earliest, latest) {
  for (const [open, close] of rangesFor(window, earliest)) {
    const receipt = Math.max(open, earliest);
    if (receipt < close && receipt <= latest) return receipt;
  }
  return null;
}

function postWindow(profile, end, mode) {
  const commute = Math.max(0, Math.min(240, Number(profile.commuteMinutes) || 0));
  let earliest = end + (mode === 'pickup' ? 0 : commute * MINUTE);
  const dateOfArrival = koreaDate(earliest);
  const requested = atTime(dateOfArrival, profile.receiveAfter);
  if (mode === 'home' && Number.isFinite(requested)) earliest = Math.max(earliest, requested);
  let latest = end + 6 * 60 * MINUTE;
  if (Number.isFinite(minutesOf(profile.sleepAt))) {
    const endDate = koreaDate(end);
    let sleep = atTime(endDate, profile.sleepAt);
    if (end >= atTime(endDate, '18:00') && sleep < end) sleep += DAY;
    latest = Math.min(latest, sleep - MINUTE);
  }
  return [earliest, latest];
}

function planDelivery({ workDate, phase, start, end, now, profile, area }) {
  const base = { id: workDate + '-' + phase, phase, receiveAt: null, cutoffAt: null, status: 'unavailable', mealId: null };
  if (!area?.eligible) return { ...base, reason: '현재 이 생활권은 시범 배송 범위 밖입니다.' };
  const mode = profile.mode ?? 'home';
  const place = mode === 'pickup'
    ? area.pickups?.find(candidate => candidate.id === profile.pickupId && candidate.candidate === true)
    : area;
  if (!place) return { ...base, reason: '수령할 픽업 후보지를 선택해 주세요.' };

  const pick = (settings) => {
    const [earliest, latest] = phase === 'pre'
      ? [start - 90 * MINUTE, start - 15 * MINUTE]
      : postWindow(settings, end, mode);
    const regular = chooseReceipt((phase === 'pre' ? place.preWindow : null) ?? place.window, earliest, latest);
    const lateHome = mode === 'home' && area.windowPolicy === 'simulation' ? area.lateWindow : null;
    const late = phase === 'pre'
      ? (regular === null ? chooseReceipt(lateHome, start - 40 * MINUTE, latest) ?? chooseReceipt(lateHome, earliest, latest) : null)
      : chooseReceipt(lateHome, earliest, latest);
    const lateSimulation = late !== null && (regular === null || late < regular);
    return { receipt: lateSimulation ? late : regular, lateSimulation };
  };
  const { receipt, lateSimulation } = pick(profile);
  if (receipt === null) {
    // Name the constraint that actually ruled the delivery out (V10 M6).
    const sleepOnly = phase !== 'pre' && Number.isFinite(minutesOf(profile.sleepAt))
      && pick({ ...profile, sleepAt: '' }).receipt !== null;
    const reason = sleepOnly ? '받을 수 있는 시간이 예정 수면시간 이후예요. 수면시간이나 수령 방식을 확인해 주세요.'
      : mode === 'pickup' ? '선택한 픽업 장소의 운영시간과 수령 가능 시간이 맞지 않아요.'
      : '받을 수 있는 시간이 시범 배송 가능시간에 포함되지 않아요.';
    return { ...base, reason };
  }
  const delivery = { ...base, receiveAt: asIso(receipt), cutoffAt: asIso(receipt - CUTOFF_HOURS * 60 * MINUTE),
    ...(lateSimulation && { lateSimulation }) };
  if (receipt <= now) return { ...delivery, reason: '수령 예정 시간이 지났습니다.' };
  if (receipt - CUTOFF_HOURS * 60 * MINUTE <= now) {
    return { ...delivery, status: 'planned', reason: '주문 접수 및 변경 마감 시간이 지났습니다.' };
  }
  return { ...delivery, status: 'planned', reason: phase === 'pre' ? '출근 전에 수령할 수 있는 시간입니다.' : '퇴근 후 수령할 수 있는 시간입니다.' };
}

export function generateSchedule({ pattern, profile, area, plan, fromDate, days = 30, now = Date.now() }) {
  const today = fromDate ?? koreaDate(now);
  const origin = asDate(pattern.startDate);
  const beginning = asDate(today);
  const nowMs = new Date(now).getTime();
  if (![origin, beginning, nowMs].every(Number.isFinite) || !Number.isInteger(days) || days < 1 || days > 30) {
    throw new RangeError('유효한 시작일과 1~30일의 조회 범위가 필요합니다.');
  }
  const cycle = pattern.cycle;
  if (!Array.isArray(cycle) || cycle.length === 0 || cycle.length > 30) throw new RangeError('근무 주기는 1~30일이어야 합니다.');
  const phases = (plan?.phases ?? ['post']).filter(phase => phase === 'pre' || phase === 'post');
  return Array.from({ length: days }, (_, index) => {
    const workDate = addDays(today, index);
    const dayIndex = (beginning - origin) / DAY + index;
    const shift = Object.hasOwn(pattern.overrides ?? {}, workDate)
      ? pattern.overrides[workDate]
      : dayIndex < 0 ? off : cycle[dayIndex % cycle.length];
    if (!shiftKinds.has(shift?.kind)) throw new RangeError('알 수 없는 근무일 유형입니다.');
    const row = { workDate, kind: shift.kind, startAt: null, endAt: null, deliveries: [],
      // Days before the schedule starts are not rest days; the calendar shows them as unset (V10 L4).
      ...(dayIndex < 0 && !Object.hasOwn(pattern.overrides ?? {}, workDate) && { beforeStart: true }) };
    if (shift.kind === 'off') return row;
    const start = atTime(workDate, shift.start);
    let end = atTime(workDate, shift.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) throw new RangeError('유효하고 서로 다른 출근·퇴근 시간이 필요합니다.');
    if (end < start) end += DAY;
    row.startAt = asIso(start);
    row.endAt = asIso(end);
    const lateEvening = shift.kind === 'evening' && (profile.mode ?? 'home') === 'home'
      && area?.windowPolicy === 'simulation' && area.lateWindow
      && (minutesOf(shift.end) >= 23 * 60 || minutesOf(shift.end) < minutesOf(shift.start));
    const receiptPhases = shift.kind === 'night' ? phases : lateEvening ? phases.filter(phase => phase === 'post') : [];
    row.deliveries = receiptPhases.map(phase => planDelivery({ workDate, phase, start, end, now:nowMs, profile, area }));
    return row;
  });
}

function isCoordinate(point) {
  return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)
    && Math.abs(point[0]) <= 90 && Math.abs(point[1]) <= 180;
}

function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin((b[0] - a[0]) * rad / 2) ** 2
    + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin((b[1] - a[1]) * rad / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function nearestRoute(origin, orders) {
  const remaining = [...orders];
  const route = [];
  let position = origin;
  while (remaining.length) {
    remaining.sort((a, b) => distanceKm(position, a.coordinate) - distanceKm(position, b.coordinate) || a.at - b.at);
    const order = remaining.shift();
    route.push(order);
    position = order.coordinate;
  }
  return route;
}

function feasibleRoute(origin, route, speedKph) {
  const first = route[0];
  let minute = first.at / MINUTE;
  let coldMinutes = distanceKm(origin, first.coordinate) / speedKph * 60;
  let previous = first;
  for (const stop of route.slice(1)) {
    const travel = distanceKm(previous.coordinate, stop.coordinate) / speedKph * 60 + 4;
    const start = Math.max(minute + travel, stop.at / MINUTE);
    coldMinutes += start - minute;
    if (start > stop.at / MINUTE + 20 || coldMinutes > 120) return false;
    minute = start;
    previous = stop;
  }
  return true;
}

function chooseRoute(origin, group, speedKph) {
  const nearest = nearestRoute(origin, group);
  if (feasibleRoute(origin, nearest, speedKph)) return nearest;
  return feasibleRoute(origin, group, speedKph) ? group : null;
}

function routeKm(origin, route) {
  let km = 0;
  let previous = origin;
  for (const order of route) {
    km += distanceKm(previous, order.coordinate);
    previous = order.coordinate;
  }
  return km + distanceKm(previous, origin);
}

export function simulateDispatch({ origin, orders, speedKph = 25 }) {
  if (!isCoordinate(origin) || !Array.isArray(orders) || orders.length > 100 || !(Number.isFinite(speedKph) && speedKph > 0)) {
    throw new RangeError('유효한 출발 좌표와 최대 100개의 모의 주문이 필요합니다.');
  }
  const stops = orders.map(order => ({ ...order, at: Date.parse(order?.receiveAt) }));
  if (stops.some(order => !isCoordinate(order.coordinate) || !Number.isFinite(order.at) || typeof order.id !== 'string')
    || new Set(stops.map(order => order.id)).size !== stops.length) {
    throw new RangeError('주문마다 고유 식별자, 수령 시각과 좌표가 필요합니다.');
  }
  stops.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const groups = [];
  for (const stop of stops) {
    const compatible = groups.find(group => stop.at - group[0].at <= 45 * MINUTE
      && group.every(existing => distanceKm(existing.coordinate, stop.coordinate) <= 8)
      && chooseRoute(origin, [...group, stop], speedKph));
    if (compatible) compatible.push(stop);
    else groups.push([stop]);
  }
  const rounded = km => Math.round(km * 100) / 100;
  const clusterRoutes = groups.map(group => {
    const route = chooseRoute(origin, group, speedKph);
    return { orderIds: route.map(stop => stop.id), firstReceiveAt: asIso(group[0].at), km: routeKm(origin, route) };
  });
  const clusters = clusterRoutes.map(({ km, ...cluster }) => ({ ...cluster, simulatedKm: rounded(km) }));
  const individualKm = rounded(stops.reduce((km, stop) => km + distanceKm(origin, stop.coordinate) * 2, 0));
  const consolidatedKm = rounded(clusterRoutes.reduce((km, cluster) => km + cluster.km, 0));
  return {
    simulated: true, method: 'straight-line', orders: stops.length, clusters, individualKm, consolidatedKm,
    reductionPercent: individualKm ? Math.max(0, Math.round((1 - consolidatedKm / individualKm) * 1000) / 10) : 0
  };
}
