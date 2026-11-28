import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, generateSchedule, koreaDate, simulateDispatch, templates } from '../server/schedule.mjs';
import { assignMeals, recommend } from '../server/recommend.mjs';

const date = '2026-12-01';
const now = '2026-11-30T01:00:00Z';
const pattern = { templateId: 'fixed-night', startDate: date, cycle: templates[0].cycle, overrides: {} };
const area = {
  id: 'busan-gangseo', eligible: true, window: { start: '05:00', end: '11:00' },
  pickups: [{ id: 'demo-station', candidate: true, window: { start: '06:00', end: '10:00' } }]
};
const profile = {
  areaId: area.id, mode: 'home', receiptSchedule:{ mode:'linked', preOffsetMinutes:30, postOffsetMinutes:30 }, preferences: {}
};

function schedule(changes = {}) {
  return generateSchedule({ pattern, profile, area, days: 30, fromDate: date, now, ...changes });
}

test('A: four nights and two off days generate next-day deliveries in a 30-day forecast', () => {
  const rows = schedule();
  assert.equal(rows.length, 30);
  assert.equal(rows.flatMap(row => row.deliveries).length, 20);
  assert.deepEqual(rows.slice(0, 6).map(row => row.kind), ['night','night','night','night','off','off']);
  assert.equal(rows[0].deliveries[0].receiveAt, '2026-12-01T22:30:00.000Z');
  assert.equal(koreaDate(rows[0].deliveries[0].receiveAt), '2026-12-02');
  assert.equal(rows[0].deliveries[0].cutoffAt, '2026-12-01T14:30:00.000Z');
  assert.deepEqual(rows[4].deliveries, []);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(schedule({ days: 14 }).length, 14);
});

test('B: a dated off or end-time override recalculates only the affected shift', () => {
  const before = schedule();
  const after = schedule({ pattern: { ...pattern, overrides: {
    '2026-12-02': { kind: 'off' }, '2026-12-03': { kind: 'night', start: '19:00', end: '08:00' }
  } } });
  assert.deepEqual(after[1].deliveries, []);
  assert.equal(after[2].deliveries[0].receiveAt, '2026-12-03T23:30:00.000Z');
  assert.equal(after[2].deliveries[0].id, before[2].deliveries[0].id);
  assert.deepEqual(after[0], before[0]);
  assert.deepEqual(after.slice(3), before.slice(3));
});

test('D: home delivery accepts any hour in a supported area, while pickup checks operating hours', () => {
  const home = schedule()[0].deliveries[0];
  const pickup = schedule({ profile: { ...profile, mode: 'pickup', pickupId: 'demo-station' } })[0].deliveries[0];
  const unsupported = schedule({ area: { ...area, id: 'ulsan', eligible: false } })[0].deliveries[0];
  const late = schedule({ profile: { ...profile, receiptSchedule:{ mode:'linked', postOffsetMinutes:240 } } })[0].deliveries[0];
  const overnight = schedule({ area: { ...area, window: { start: '20:00', end: '08:00' } } })[0].deliveries[0];
  assert.equal(pickup.receiveAt, '2026-12-01T22:30:00.000Z');
  assert.equal(home.receiveAt, pickup.receiveAt);
  assert.equal(unsupported.status, 'unavailable');
  assert.equal(unsupported.receiveAt, null);
  assert.equal(late.status, 'planned');
  assert.equal(late.receiveAt, '2026-12-02T02:00:00.000Z');
  assert.equal(overnight.receiveAt, home.receiveAt);
});

test('pre-shift pickup honors its extended operating hours on the shift start date', () => {
  const plan = { id: 'both', phases: ['post','pre'] };
  const settings = { ...profile, mode:'pickup', pickupId:'demo-station', receiptSchedule:{ ...profile.receiptSchedule, preOffsetMinutes:90 } };
  const pickups = [{...area.pickups[0], preWindow:{ start:'16:00', end:'19:00' }}];
  const eligible = schedule({ plan, profile:settings, area:{...area, pickups} })[0].deliveries;
  const closed = schedule({ plan, profile:settings })[0].deliveries;
  assert.equal(eligible.find(d => d.phase === 'pre').receiveAt, '2026-12-01T08:30:00.000Z');
  assert.equal(closed.find(d => d.phase === 'pre').status, 'unavailable');
});

test('H: invalid patterns and missing pickup windows are explicit, and an elapsed cutoff stays visible', () => {
  assert.throws(() => schedule({ pattern: { ...pattern, startDate: '2026-11-31' } }), /시작일/);
  assert.throws(() => schedule({ pattern: { ...pattern, cycle: [] } }), /근무 주기/);
  assert.throws(() => schedule({ pattern: { ...pattern, cycle: [{ kind: 'night', start: '07:00', end: '07:00' }] } }), /출근·퇴근/);
  assert.equal(schedule({ profile: { ...profile, mode: 'pickup', pickupId: 'missing' } })[0].deliveries[0].status, 'unavailable');
  const closed = schedule({ profile:{...profile, mode:'pickup', pickupId:'demo-station'},
    area:{...area, pickups:[{...area.pickups[0], window:null}]} })[0].deliveries[0];
  assert.equal(closed.reasonCode, 'pickup_hours');
  assert.match(schedule({ now: '2026-12-01T15:00:00Z' })[0].deliveries[0].reason, /마감/);
  assert.equal(schedule({ now: '2026-12-01T23:00:00Z' })[0].deliveries[0].status, 'unavailable');
});

function meal(id, attrs = {}) {
  return {
    id, price: 7800, stock: 20, phase: 'post', kind: 'demo', areaIds: [area.id],
    ingredients: ['닭고기','현미'], allergens: [], allergensKnown: true,
    nutrition: { protein: 30, sodium: 500, kcal: 500, weight: 330 }, ...attrs
  };
}

test('C: recommendation admits eligible menu IDs only and excludes undeclared or avoided contents', () => {
  const meals = [
    meal('known'),
    meal('soy', { allergens: ['대두'] }),
    meal('fish', { ingredients: ['연어'] }),
    meal('unknown', { allergens: null, allergensKnown: false }),
    meal('empty', { stock: 0 }),
    meal('far', { areaIds: ['ulsan'] }),
    meal('wrong-phase', { phase: 'pre' })
  ];
  const prefs = { likes: ['닭고기'], avoids: ['생선'], allergens: ['대두'], protein: 'high' };
  const result = recommend(meals, { ...profile, preferences: prefs }, 'post');
  assert.deepEqual(result.map(row => row.mealId), ['known']);
  assert.match(result[0].reasons.join(' '), /닭고기/);
});

test('the meal plan varies menus, respects cumulative demo stock and flags unassignable deliveries', () => {
  const meals = [meal('first', { stock: 2 }), meal('second', { stock: 1 })];
  const scheduled = schedule({ days: 6 });
  const deliveries = assignMeals(scheduled, meals, profile).flatMap(row => row.deliveries);
  assert.equal(deliveries.filter(row => row.mealId === 'first').length, 2);
  assert.equal(deliveries.filter(row => row.mealId === 'second').length, 1);
  assert.notEqual(deliveries[0].mealId, deliveries[1].mealId);
  assert.equal(deliveries[3].status, 'unavailable');
});

test('verified known allergens are required when filtering, and nutritional ranking uses recorded values', () => {
  const menu = [
    meal('undisclosed', { allergensKnown: undefined }),
    meal('cross-contact', { mayContain: ['굴소스'] }),
    meal('expensive', { price: 9000 }),
    meal('heavy', { nutrition: { sodium: 1200, kcal: 800, weight: 500 } }),
    meal('light', { nutrition: { sodium: 250, kcal: 350, weight: 270 } })
  ];
  const result = recommend(menu, { ...profile, preferences: { allergens: ['굴'], budget: 8000, portion: 'light', sodium: 'low' } }, 'post');
  assert.deepEqual(result.map(item => item.mealId), ['light', 'heavy']);
  assert.match(result[0].reasons.join(' '), /250mg/);
});

test('F: dispatch clusters compare equal synthetic stops within time and location limits', () => {
  const result = simulateDispatch({ origin: [35.1, 128.9], orders: [
    { id: 'one', coordinate: [35.11, 128.91], receiveAt: '2026-12-02T00:10:00+09:00' },
    { id: 'two', coordinate: [35.12, 128.92], receiveAt: '2026-12-02T00:25:00+09:00' },
    { id: 'three', coordinate: [35.12, 128.92], receiveAt: '2026-12-02T02:25:00+09:00' },
    { id: 'four', coordinate: [35.21, 129.12], receiveAt: '2026-12-02T00:20:00+09:00' }
  ] });
  assert.equal(result.simulated, true);
  assert.equal(result.method, 'straight-line');
  assert.deepEqual(result.clusters.map(cluster => cluster.orderIds), [['one','two'], ['four'], ['three']]);
  assert.ok(result.consolidatedKm < result.individualKm);
  assert.equal(result.orders, 4);
  assert.throws(() => simulateDispatch({ origin: [95, 127], orders: [] }), /출발 좌표/);
  assert.throws(() => simulateDispatch({ origin: [35, 127], orders: [null] }), /수령 시각/);
});
