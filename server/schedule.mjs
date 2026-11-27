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
export const shiftDefaults = { day, evening, night };

export const templates = [
  { id: 'fixed-night', name: '고정 야간근무', cycle: [night, night, night, night, off, off] },
  { id: 'two-two', name: '2조 2교대', cycle: [day, day, night, night, off, off] },
  { id: 'three-two', name: '3조 2교대', cycle: [day, day, off, night, night, off] },
  // Representative examples only; workplaces differ, so the UI asks the user to check days and times.
  { id: 'three-shift', name: '3교대 예시 (각 2일, 휴무 2일)', cycle: [morning, morning, evening, evening, late, late, off, off] },
  { id: 'four-two', name: '4조 2교대', cycle: [day, day, off, off, night, night, off, off] },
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

export function receivingSettings(profile) {
  const settings = profile?.receiptSchedule ?? {};
  return { mode: 'linked', dates: [], pre: '', post: '', preOffsetMinutes: 40, postOffsetMinutes: 0, ...settings };
}

export function receivingPlace(profile, area, requireAddress) {
  if (!area?.eligible) return { issue: { code:'unsupported_area', message:'선택한 생활권은 현재 배송 시범 권역에 포함되지 않아요.' } };
  if (profile.mode === 'pickup') {
    const pickup = area.pickups?.find(place => place.id === profile.pickupId && place.candidate === true);
    return pickup ? { windows:[pickup.window, pickup.preWindow] }
      : { issue: { code:'no_pickup', message:'픽업 후보지를 선택하거나 맞춤 배송으로 바꿔 주세요.' } };
  }
  if (requireAddress && !profile.deliveryAddress?.base) {
    return { issue: { code:'no_address', message:'맞춤 배송을 받으려면 배송지를 먼저 등록해 주세요.' } };
  }
  const late = area.windowPolicy === 'simulation' ? area.lateWindow : null;
  return { windows:[area.window, area.preWindow], late };
}

function nearestReceipt(ranges, desired, earliest, latest) {
  let closest = null;
  for (const [open, close] of ranges) {
    const min = Math.max(open, earliest);
    const max = Math.min(close - MINUTE, latest);
    if (min > max) continue;
    const candidate = Math.min(max, Math.max(min, desired));
    if (closest === null || Math.abs(candidate - desired) < Math.abs(closest - desired)) closest = candidate;
  }
  return closest;
}

function planDelivery({ row, phase, now, profile, place, settings, selected }) {
  const direct = settings.mode === 'direct';
  const workDate = direct ? null : row.workDate;
  const shiftEnd = Date.parse(row.endAt);
  const desired = direct ? atTime(row.workDate, settings[phase])
    : phase === 'pre' ? Date.parse(row.startAt) - settings.preOffsetMinutes * MINUTE
      : settings.linkedPostTime ? atTime(koreaDate(shiftEnd), settings.linkedPostTime)
        : shiftEnd + settings.postOffsetMinutes * MINUTE;
  const hasDesired = Number.isFinite(desired);
  const base = { id:(direct ? 'direct-' : '') + row.workDate + '-' + phase, phase, workDate,
    receiveDate:hasDesired ? koreaDate(desired) : direct ? row.workDate : null, requestedAt:hasDesired ? asIso(desired) : null,
    receiveAt:null, cutoffAt:null, status:'unavailable', mealId:null, scheduleMode:settings.mode };
  const blocked = (reasonCode, reason) => ({ ...base, reasonCode, reason });
  if (place.issue) return blocked(place.issue.code, place.issue.message);
  if (!hasDesired) return blocked('missing_time', phase === 'pre' ? '출근 전 희망 수령시간을 입력해 주세요.' : '희망 수령시간을 입력해 주세요.');
  if (direct && selected.length === 2 && settings.pre === settings.post) {
    return blocked('same_receipt_time', '두 수령시간을 다르게 선택해 주세요.');
  }
  if (!direct && phase === 'post' && desired < shiftEnd) {
    return blocked('before_shift_end', '희망 수령시간이 퇴근시간보다 일러요.');
  }
  if (desired <= now) return blocked('elapsed', '수령 예정 시간이 지났습니다.');
  const regular = place.windows.flatMap(window => rangesFor(window, desired));
  const late = rangesFor(place.late, desired);
  const fits = ([open, close]) => desired >= open && desired < close;
  const regularFits = regular.some(fits);
  const lateFits = late.some(fits);
  const cutoff = desired - CUTOFF_HOURS * 60 * MINUTE;
  if (!regularFits && !lateFits) {
    const earliest = Math.max(Math.floor(now / MINUTE) * MINUTE + (CUTOFF_HOURS * 60 + 1) * MINUTE,
      !direct && phase === 'post' ? shiftEnd : -Infinity);
    const latest = !direct && phase === 'pre' ? Date.parse(row.startAt) - MINUTE : Infinity;
    const alternative = nearestReceipt([...regular, ...late], desired, earliest, latest);
    return { ...blocked(profile.mode === 'pickup' ? 'pickup_hours' : 'delivery_hours',
      profile.mode === 'pickup' ? '희망 수령시간이 픽업 후보지 운영시간에 포함되지 않아요.'
        : '희망 수령시간이 시범 배송 가능시간에 포함되지 않아요.'),
      ...(alternative !== null && { alternativeAt:asIso(alternative) }) };
  }
  return { ...base, receiveAt:asIso(desired), cutoffAt:asIso(cutoff), status:'planned',
    ...(!regularFits && lateFits && { lateSimulation:true }),
    ...(cutoff <= now && { reasonCode:'change_cutoff', reason:'주문 접수 및 변경 마감 시간이 지났습니다.' }) };
}

export function generateSchedule({ pattern, profile, area, plan, fromDate, days = 30, now = Date.now(), requireAddress = false }) {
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
  const settings = receivingSettings(profile);
  const direct = settings.mode === 'direct';
  const place = receivingPlace(profile, area, requireAddress);
  return Array.from({ length: days }, (_, index) => {
    const workDate = addDays(today, index);
    const dayIndex = (beginning - origin) / DAY + index;
    const hasOverride = Object.hasOwn(pattern.overrides ?? {}, workDate);
    const unset = !hasOverride && (pattern.configured === false || dayIndex < 0);
    const shift = hasOverride
      ? pattern.overrides[workDate]
      : unset ? off : cycle[dayIndex % cycle.length];
    if (!shiftKinds.has(shift?.kind)) throw new RangeError('알 수 없는 근무일 유형입니다.');
    const row = { workDate, kind: shift.kind, startAt: null, endAt: null, deliveries: [],
      ...(unset && { beforeStart:true }) };
    if (shift.kind !== 'off') {
      const start = atTime(workDate, shift.start);
      let end = atTime(workDate, shift.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) throw new RangeError('유효하고 서로 다른 출근·퇴근 시간이 필요합니다.');
      if (end < start) end += DAY;
      row.startAt = asIso(start);
      row.endAt = asIso(end);
    }
    const selected = direct ? phases.filter(phase => (phase === 'pre' ? settings.preDates ?? settings.dates : settings.dates).includes(workDate))
      : shift.kind === 'off' ? [] : phases;
    row.deliveries = selected.map(phase => planDelivery({ row, phase, now:nowMs, profile, place, settings, selected }));
    if (!selected.length) row.receivingIssue = direct ? { code:'not_selected', message:'수령 날짜로 선택하지 않은 날이에요.' }
      : unset ? { code:'no_pattern', message:'근무표가 설정되지 않은 날이에요.' }
        : { code:'day_off', message:'근무 연동 일정의 휴무일이에요.' };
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
