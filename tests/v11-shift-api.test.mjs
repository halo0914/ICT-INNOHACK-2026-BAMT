import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { BAMT_CLAUDE_MODEL } from '../server/claude.mjs';
import { openDatabase } from '../server/local-db.mjs';

test('S-5 API: a shortened Claude cycle never replaces the saved pattern or the explicit eight-day cycle', async t => {
  const DB = openDatabase();
  t.after(() => DB.close());
  const groups = [
    {kind:'day',days:2,start:null,end:null},
    {kind:'night',days:2,start:'12:00',end:'22:00'},
    {kind:'off',days:2,start:null,end:null},
  ];
  let providerCalls = 0;
  const env = {
    DB, BAMT_TEST_NOW:'2026-11-27T06:30Z', ANTHROPIC_API_KEY:'test-key',
    BAMT_CLAUDE_FETCH:async () => {
      providerCalls++;
      return Response.json({
        model:BAMT_CLAUDE_MODEL, stop_reason:'end_turn', content:[{ type:'text', text:JSON.stringify({
          action:'create', question:'none', startDate:null, groups, overrides:[],
        }) }],
      });
    },
  };
  let token;
  const request = async (route, method = 'GET', body) => {
    const res = await worker.fetch(new Request('http://bamt.test/api/' + route, {
      method, headers:{ 'content-type':'application/json', ...(token && {authorization:'Bearer '+token}) },
      ...(body && {body:JSON.stringify(body)}),
    }), env);
    return {status:res.status, data:await res.json()};
  };
  token = (await request('sessions','POST')).data.token;
  const previous = {
    templateId:'custom', startDate:'2026-11-27', cycle:[{kind:'night',start:'12:00',end:'22:00'},{kind:'off'}], overrides:{}, configured:true,
  };
  assert.equal((await request('account','PATCH',{pattern:previous})).status, 200);
  const text = '4조 2교대예요. 주주야야비비휴휴';
  const rejected = await request('parse','POST',{text,modelConsent:true});
  assert.equal(rejected.status, 503);
  assert.equal(rejected.data.error.code, 'local_analysis_needed');
  assert.deepEqual((await request('account')).data.pattern, previous);

  const fallback = await request('parse','POST',{text});
  assert.equal(fallback.status, 200);
  assert.equal(fallback.data.provider, 'local');
  assert.equal(fallback.data.pattern.cycle.map(shift=>shift.kind[0]).join(''), 'ddnnoooo');
  assert.equal(fallback.data.pattern.cycle[2].start, '19:00');
  assert.equal(fallback.data.reference, true);
  assert.equal(providerCalls, 1);

  groups[2].days = 4;
  const accepted = await request('parse','POST',{text,modelConsent:true});
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.provider, 'anthropic');
  assert.deepEqual(accepted.data.pattern, fallback.data.pattern);
  assert.deepEqual((await request('account')).data.pattern, previous);
});
