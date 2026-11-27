import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { openDatabase } from '../server/local-db.mjs';

test('V11 public responses retain pickup data and retire supply-chain research routes', async () => {
  const request = (path, method = 'GET') => worker.fetch(new Request(`https://bamt.test${path}`, { method }), {});
  const catalog = await (await request('/api/catalog')).json();
  assert.equal(catalog.foods.length, 241);
  assert.ok(catalog.areas.some(area => area.pickups?.length));
  for (const field of ['complexes', 'suppliers']) assert.equal(Object.hasOwn(catalog, field), false);
  for (const method of ['GET', 'POST']) assert.equal((await request('/api/dispatch', method)).status, 404);
  assert.equal((await request('/api/regions/busan-gangseo')).status, 404);
  assert.equal((await request('/assets/fonts/NanumSquare-OFL.txt')).status, 200);
});

test('V11 keeps basic shift analysis available when the paid-provider session limit is reached', async t => {
  const DB = openDatabase();
  t.after(() => DB.close());
  let upstream = 0;
  const env = { DB, ANTHROPIC_API_KEY:'synthetic-test-credential', BAMT_CLAUDE_FETCH:async () => {
    upstream++;
    return Response.json({}, {status:429});
  } };
  const {token} = await (await worker.fetch(new Request('https://bamt.test/api/sessions', {method:'POST'}), env)).json();
  const create = modelConsent => worker.fetch(new Request('https://bamt.test/api/parse', {
    method:'POST', headers:{'content-type':'application/json',authorization:`Bearer ${token}`},
    body:JSON.stringify({text:'야간 이틀 일하고 닷새 쉬어요.',modelConsent})
  }), env);
  const first = await create(true);
  assert.equal(first.status,503);
  assert.equal((await first.json()).error.code,'local_analysis_needed');
  for (let i = 0; i < 9; i++) await create(true);
  const limited = await create(true);
  assert.equal(limited.status,429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal(upstream,10);
  const basic = await create(false);
  assert.equal(basic.status,200);
  assert.equal((await basic.json()).pattern.cycle.length,7);
  assert.equal(upstream,10);
});
