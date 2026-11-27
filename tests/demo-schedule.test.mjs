import assert from 'node:assert/strict';
import test from 'node:test';
import { bamtClaudeShift } from '../server/claude.mjs';
import { parseBamtInput } from '../server/language.mjs';
import { generateSchedule, templates } from '../server/schedule.mjs';

const startDate = '2026-12-31';
const now = Date.parse('2026-12-30T03:00:00Z');
const account = { pattern: { templateId:'fixed-night', startDate, cycle:templates[0].cycle, overrides:{} } };
const area = { eligible:true, window:{ start:'05:00',end:'11:00' },
  preWindow:{ start:'16:00',end:'20:00' }, lateWindow:{ start:'20:00',end:'00:30' }, windowPolicy:'simulation' };

function demo(text, phase, postOffsetMinutes = 20) {
  const result = parseBamtInput(text, account, now);
  assert.deepEqual(result.questions, []);
  const pattern = { ...account.pattern, ...result.pattern };
  const [row] = generateSchedule({ pattern, profile:{mode:'home',receiptSchedule:{mode:'linked',postOffsetMinutes}}, area,
    plan:{ phases:[phase] }, fromDate:startDate, now, days:1 });
  return { pattern, row, order:row.deliveries[0] };
}

test('23:10 overnight shift preserves calendar rollover and permits simulated 22:30 acquisition', () => {
  const { pattern, row, order } = demo('야간 이틀 일하고 닷새 쉬어. 밤 11시 10분에 출근해서 다음 날 아침 8시에 퇴근해.', 'pre');
  assert.deepEqual(pattern.cycle.map(day=>day.kind), ['night','night','off','off','off','off','off']);
  assert.equal(row.endAt,'2026-12-31T23:00:00.000Z');
  assert.equal(order.receiveAt,'2026-12-31T13:30:00.000Z');
  assert.equal(order.lateSimulation,true);
});

test('밤 12시 means 00:00 and a 40-minute lead lands on the previous local day', () => {
  const { row, order } = demo('밤 12시에 출근해서 아침 9시에 퇴근해.', 'pre');
  assert.equal(row.startAt,'2026-12-30T15:00:00.000Z');
  assert.equal(row.endAt,'2026-12-31T00:00:00.000Z');
  assert.equal(order.receiveAt,'2026-12-30T14:20:00.000Z');
});

test('late post-shift delivery follows the selected interval and respects a changed time', () => {
  const { order } = demo('오후 3시에 출근하고 밤 11시 10분에 퇴근해.', 'post');
  assert.equal(order.receiveAt,'2026-12-31T14:30:00.000Z');
  assert.equal(order.lateSimulation,true);
  const later = demo('오후 3시에 출근하고 밤 11시 25분에 퇴근해.', 'post');
  assert.equal(later.order.receiveAt,'2026-12-31T14:45:00.000Z');
});

test('late home windows never apply to an unverified pickup or operational area', () => {
  const pattern = { ...account.pattern, cycle:[{ kind:'night',start:'23:10',end:'08:00' }] };
  const args = {pattern,plan:{phases:['pre']},fromDate:startDate,now,days:1};
  const [publicRow] = generateSchedule({ ...args, profile:{mode:'home'},area:{...area,windowPolicy:'operational'} });
  const [pickupRow] = generateSchedule({ ...args, profile:{mode:'pickup',pickupId:'x'},
    area:{...area,pickups:[{id:'x',candidate:true,window:{start:'06:00',end:'09:00'}}]} });
  assert.equal(publicRow.deliveries[0].status, 'unavailable');
  assert.equal(pickupRow.deliveries[0].status, 'unavailable');
});

test('a structured evening shift ending at 23:10 still receives the simulated post-shift meal', () => {
  const sentence = '오후 3시에 출근하고 밤 11시 10분에 퇴근해.';
  const local = parseBamtInput(sentence, account, now);
  const value = {action:'modify',question:'none',startDate:null,overrides:[],groups:[
    {kind:'evening',days:4,start:'15:00',end:'23:10'},
    {kind:'off',days:2,start:null,end:null}
  ]};
  const draft = bamtClaudeShift(value,sentence,local,account);
  assert.equal(draft?.pattern?.cycle[0]?.kind,'evening');
  const pattern = { ...account.pattern, ...draft.pattern };
  const args = {pattern,profile:{mode:'home',receiptSchedule:{mode:'linked',postOffsetMinutes:20}},area,plan:{phases:['pre','post']},fromDate:startDate,now,days:1};
  const [row] = generateSchedule(args);
  assert.equal(row.deliveries.length,2);
  assert.equal(row.deliveries[0].reasonCode,'delivery_hours');
  assert.equal(row.deliveries[1].receiveAt,'2026-12-31T14:30:00.000Z');
  assert.equal(row.deliveries[1].lateSimulation,true);
  const [ordinaryEvening] = generateSchedule({...args,pattern:{...pattern,cycle:[{kind:'evening',start:'14:00',end:'22:00'}]}});
  assert.equal(ordinaryEvening.deliveries[1].receiveAt,'2026-12-31T13:20:00.000Z');
});
