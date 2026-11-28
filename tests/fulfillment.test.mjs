import { ensureTestAddress, linkedPattern, linkedReceiptProfile } from './support/address.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';

const address = { label: '집', base: '부산 강서구 시험로 1', detail: '연습동', instructions: '공개 시연 주소' };
const secondAddress = { label: '직장', base: '부산 강서구 시연로 2', detail: '', instructions: '안내소 앞' };

function demo(t) {
  const DB = openDatabase();
  t.after(() => DB.close());
  const env = { DB, BAMT_TEST_NOW: '2026-11-27T06:30:00.000Z' };
  async function request(path, method = 'GET', token, body) {
    if (path === 'subscription' && method === 'POST') await ensureTestAddress(async () => (await request('account', 'GET', token)).data.profile, profile => request('account', 'PATCH', token, { profile }));
    const response = await worker.fetch(new Request('https://bamt.test/api/' + path, {
      method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    }), env);
    return { status: response.status, data: await response.json() };
  }
  return { env, request, session: async () => (await request('sessions', 'POST')).data.token };
}

test('배송지 저장은 게스트끼리 격리되고 예정 주문과 확정 주문의 주소를 구분한다', async t => {
  const { env, request, session } = demo(t);
  const guest = await session();
  const stranger = await session();
  const saved = await request('account', 'PATCH', guest, {
    profile: { ...linkedReceiptProfile, deliveryAddress: address }, pattern:linkedPattern,
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.data.profile.deliveryAddress, address);

  const checkout = await request('subscription', 'POST', guest, { planId: 'post' });
  assert.equal(checkout.status, 201);
  const first = checkout.data.orders.find(order => order.status === 'planned');
  assert.deepEqual(first.receipt.deliveryAddress, address);
  env.BAMT_TEST_NOW = first.cutoffAt;

  const updated = await request('account', 'PATCH', guest, { profile: { deliveryAddress: secondAddress } });
  assert.equal(updated.status, 200);
  const reloaded = (await request('account', 'GET', guest)).data;
  assert.deepEqual(reloaded.profile.deliveryAddress, secondAddress);
  const locked = reloaded.orders.find(order => order.id === first.id);
  assert.equal(locked.status, 'locked');
  assert.deepEqual(locked.receipt.deliveryAddress, address);
  assert.deepEqual(reloaded.orders.find(order => order.status === 'planned').receipt.deliveryAddress, secondAddress);

  const unrelated = (await request('account', 'GET', stranger)).data;
  assert.equal(unrelated.profile.deliveryAddress, null);
  assert.equal(unrelated.orders.length, 0);
  assert.equal((await request('account')).status, 401);
  const publicCatalog = (await request('catalog')).data;
  assert.equal(JSON.stringify(publicCatalog).includes(secondAddress.base), false);
});

test('픽업 할인은 서버의 미리보기와 저장한 모의 결제 금액에 동일하게 반영된다', async t => {
  const { request, session } = demo(t);
  const guest = await session();
  const { pickupDiscount, areas } = (await request('catalog')).data;
  const home = await request('quote?planId=post', 'GET', guest);
  assert.equal(pickupDiscount, 1500);
  assert.equal(home.data.pricing, null, 'home delivery without an address shows no payment amount');
  assert.equal(home.data.blocked.code, 'no_address');
  await request('account', 'PATCH', guest, {
    profile: { ...linkedReceiptProfile, deliveryAddress:address }, pattern:linkedPattern,
  });
  const addressed = await request('quote?planId=post', 'GET', guest);
  assert.deepEqual(addressed.data.pricing, { baseAmount: 89000, pickupDiscount: 0, amount: 89000 });
  const pickup = areas.find(area => area.id === 'busan-gangseo').pickups.find(item => item.candidate);
  const settings = await request('account', 'PATCH', guest, { profile: { mode: 'pickup', pickupId: pickup.id, deliveryAddress: address } });
  assert.equal(settings.status, 200);

  const quote = await request('quote?planId=post', 'GET', guest);
  assert.deepEqual(quote.data.pricing, { baseAmount: 89000, pickupDiscount: 1500, amount: 87500 });
  const checkout = await request('subscription', 'POST', guest, { planId: 'post', amount: 1 });
  assert.equal(checkout.status, 201);
  assert.equal(checkout.data.subscription.amount, quote.data.pricing.amount);
  assert.equal(checkout.data.subscription.baseAmount, quote.data.pricing.baseAmount);
  assert.equal(checkout.data.subscription.pickupDiscount, quote.data.pricing.pickupDiscount);
  const pickupOrder = checkout.data.orders.find(order => order.status === 'planned');
  assert.equal(pickupOrder.receipt.pickupId, pickup.id);
  assert.equal(Object.hasOwn(pickupOrder.receipt, 'deliveryAddress'), false);

  const switchedHome = await request('account', 'PATCH', guest, { profile: { mode: 'home' } });
  assert.equal(switchedHome.data.subscription.amount, 87500);
  assert.deepEqual(switchedHome.data.subscription.nextPricing, addressed.data.pricing);
  assert.deepEqual(switchedHome.data.orders.find(order => order.status === 'planned').receipt.deliveryAddress, address);

  const switchedPickup = await request('account', 'PATCH', guest, { profile: { mode: 'pickup', pickupId: pickup.id } });
  assert.equal(switchedPickup.data.subscription.amount, 87500);
  assert.deepEqual(switchedPickup.data.subscription.nextPricing, quote.data.pricing);
  assert.equal(switchedPickup.data.orders.find(order => order.status === 'planned').receipt.pickupId, pickup.id);
});

test('잘못된 배송지 입력은 거부하고 기존 배송지는 유지한다', async t => {
  const { request, session } = demo(t);
  const guest = await session();
  await request('account', 'PATCH', guest, { profile: { deliveryAddress: address } });
  for (const invalid of [{ ...address, base: '' }, { ...address, detail: 'x'.repeat(121) }, { ...address, label: '집\u0000' }, { ...address, otherUser: 'guest-2' }]) {
    const response = await request('account', 'PATCH', guest, { profile: { deliveryAddress: invalid } });
    assert.equal(response.status, 400);
  }
  const reloaded = await request('account', 'GET', guest);
  assert.deepEqual(reloaded.data.profile.deliveryAddress, address);
  const cleared = await request('account', 'PATCH', guest, { profile: { deliveryAddress: null } });
  assert.equal(cleared.data.profile.deliveryAddress, null);
});

test('근무 달력은 한국 시간 기준으로 31일과 연도 경계를 조회한다', async t => {
  const { env, request, session } = demo(t);
  env.BAMT_TEST_NOW = '2026-12-30T06:30:00.000Z';
  const guest = await session();
  await request('account', 'PATCH', guest, { profile:linkedReceiptProfile, pattern: {
    startDate: '2026-12-31', cycle: [{ kind: 'night', start: '23:10', end: '08:00' }, { kind: 'off' }]
  } });

  const december = await request('calendar?month=2026-12', 'GET', guest);
  assert.equal(december.status, 200);
  assert.equal(december.data.month, '2026-12');
  assert.equal(december.data.rows.length, 31);
  const lastShift = december.data.rows.at(-1);
  assert.equal(lastShift.workDate, '2026-12-31');
  assert.equal(lastShift.startAt, '2026-12-31T14:10:00.000Z');
  assert.equal(lastShift.endAt, '2026-12-31T23:00:00.000Z');
  assert.ok(lastShift.deliveries.some(order => order.receiveAt?.startsWith('2026-12-31T23:')));

  const january = await request('calendar?month=2027-01', 'GET', guest);
  assert.equal(january.data.rows[0].workDate, '2027-01-01');
  assert.equal(january.data.rows[0].kind, 'off');
  assert.equal(january.data.rows[1].kind, 'night');
  assert.equal(january.data.rows.at(-1).workDate, '2027-01-31');
  assert.equal((await request('calendar?month=2027-13', 'GET', guest)).status, 400);
  assert.equal((await request('calendar?month=2027-01')).status, 401);
});

test('배송지 정보는 동의된 Claude 요청에도 전송하지 않는다', async t => {
  const { env, request, session } = demo(t);
  env.ANTHROPIC_API_KEY = 'synthetic-test-credential';
  const guest = await session();
  await request('account', 'PATCH', guest, { profile: {
    deliveryAddress: { ...address, base: '신평동 662' }
  } });
  const seen = [];
  env.BAMT_CLAUDE_FETCH = async (_url, options) => {
    const payload = JSON.parse(options.body);
    const message = JSON.parse(payload.messages[0].content);
    seen.push(message);
    const value = Object.hasOwn(message, 'currentPattern')
      ? { action: 'clarify', question: 'conflict', startDate: null, overrides: [], groups: [] }
      : { goal: 'diet', highProtein: false, size: null, preferred: [], allergies: [], mild: false, noFried: false, excluded: [] };
    return Response.json({ model: payload.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(value) }] });
  };

  const shiftRequest = await request('parse', 'POST', guest, { text: '야간 2일하고 5일 휴무야', modelConsent: true });
  assert.equal(shiftRequest.status, 200);
  assert.deepEqual(Object.keys(seen[0]).sort(), ['currentPattern', 'input', 'today']);
  const mealRequest = await request('meal-design', 'POST', guest, { stateText: '요즘 다이어트 중이에요.', modelConsent: true });
  assert.equal(mealRequest.status, 200);
  assert.deepEqual(seen[1], { input: '요즘 다이어트 중이에요.' });

  const pastedAddress = await request('parse', 'POST', guest, { text: '신 평 동 ６６２에서 출근해요', modelConsent: true });
  assert.equal(pastedAddress.status, 503);
  assert.equal(pastedAddress.data.error.code, 'local_analysis_needed');
  assert.equal(seen.length, 2);
});
