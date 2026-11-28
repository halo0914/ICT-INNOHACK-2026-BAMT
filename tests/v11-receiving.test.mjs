import assert from 'node:assert/strict';
import test from 'node:test';
import { generateSchedule } from '../server/schedule.mjs';
import { patchBamtAccount } from '../server/account.mjs';

const now = Date.parse('2026-11-27T06:00:00Z');
const area = { id:'pilot', eligible:true, window:{start:'05:00',end:'11:00'}, preWindow:{start:'16:00',end:'20:00'},
  lateWindow:{start:'20:00',end:'00:30'}, windowPolicy:'simulation', pickups:[{id:'pickup',candidate:true,window:{start:'06:00',end:'09:30'}}] };
const day = '2026-11-28';
const work = { kind:'night', start:'19:00', end:'07:00' };
const schedule = (profile, pattern = { startDate: day, cycle:[work] }, options = {}) => generateSchedule({
  pattern, profile:{ mode:'home', ...profile }, area, fromDate:day, days:1, now, ...options,
});
const exact = { mode:'direct', dates:[day], post:'17:37' };

test('V11 direct receipt targets an explicitly selected minute and operates on an unset rest day', () => {
  const pattern = { startDate:day, configured:false, cycle:[{kind:'off'}] };
  const [chosen, unselected] = schedule({ receiptSchedule:exact }, pattern, { days:2 });
  assert.equal(chosen.deliveries[0].receiveAt, '2026-11-28T08:37:00.000Z');
  assert.equal(chosen.deliveries[0].workDate, null);
  assert.equal(chosen.deliveries[0].receiveDate, day);
  assert.equal(unselected.deliveries.length, 0);
});

test('V11 legacy commute and sleep values cannot affect linked receipt clocks', () => {
  const profile = { receiptSchedule:{ mode:'linked', preOffsetMinutes:40, postOffsetMinutes:0 } };
  const ordinary = schedule(profile);
  const ignored = schedule({ ...profile, commence:18, commuteMinutes:180, sleepAt:'07:00', receiveAfter:'10:30' });
  assert.deepEqual(ignored, ordinary);
  const [delivery] = ordinary[0].deliveries;
  assert.equal(delivery.receiveAt,'2026-11-28T22:00:00.000Z');
  assert.equal(delivery.receiveDate,'2026-11-29');
});

test('V11 named shift labels cannot change any of the independent timing cases', () => {
  const examples = [['14:00','22:00',35],['14:00','22:30',35],['15:00','23:00',35],['12:00','22:00',35],
    ['14:00','06:00',35],['16:00','06:00',35],['02:00','10:00',35],['07:00','19:00',35]];
  for (const [start,end,postOffsetMinutes] of examples) {
    const results = ['day','evening','night'].map(kind => schedule({ receiptSchedule:{mode:'linked',postOffsetMinutes} },
      {startDate:day,cycle:[{kind,start,end} ]})[0].deliveries);
    for (const deliveries of results) assert.equal(deliveries.length,1);
    assert.deepEqual(results[0],results[1]);
    assert.deepEqual(results[0],results[2]);
  }
});

test('V11 direct pickup operating hours preserve rejected exact time with a non-booked alternative', () => {
  const [slot] = schedule({ mode:'pickup',pickupId:'pickup',receiptSchedule:exact })[0].deliveries;
  assert.equal(slot.receiveAt,null);
  assert.equal(slot.requestedAt,'2026-11-28T08:37:00.000Z');
  assert.equal(slot.reasonCode,'pickup_hours');
  assert.equal(slot.alternativeAt,'2026-11-28T00:29:00.000Z');
});

test('V11 explicit pre and post dates can span a year boundary without an invented order', () => {
  const dates = ['2027-01-01'];
  const receiptSchedule = { mode:'direct', dates, preDates:['2026-12-31'], pre:'23:45', post:'06:20' };
  const rows = schedule({ receiptSchedule },{startDate:day,cycle:[{kind:'off'}]},
    { fromDate:'2026-12-31', days:2, plan:{phases:['post','pre']} });
  assert.deepEqual(rows.map(row=>row.deliveries.map(slot=>[slot.phase,slot.receiveDate])),[[['pre','2026-12-31']],[['post','2027-01-01']]]);
});

test('V11 edited cycles invalidate non-matching template IDs and keep saved association data', () => {
  const account = { profile:{receiptSchedule:exact}, pattern:{templateId:'fixed-night',startDate:day,cycle:[work],overrides:{}} };
  const patched = patchBamtAccount(account,{pattern:{templateId:'fixed-night',cycle:[{kind:'off'}]}},{areas:[area]});
  assert.equal(patched.pattern.templateId,'custom');
  assert.equal(patched.pattern.configured,true);
  assert.deepEqual(patched.profile.receiptSchedule,exact);
});
