import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import { BAMT_CLAUDE_MODEL, bamtClaudeExtract, bamtClaudeMeal, bamtClaudeModelAccess } from '../server/claude.mjs';
import { parseHybridMealIntent } from '../server/meal-design.mjs';
import { openDatabase } from '../server/local-db.mjs';

const fixtureCredential = 'synthetic-test-credential';
const mealText = '다이어트 중이고 단백질은 충분히 챙기고 생선은 빼 주세요.';
const goodMeal = {
  goal:'diet', highProtein:true, size:null, preferred:[], allergies:[], mild:false, noFried:false,
  excluded:[{food:'생선',source:'생선은 빼 주세요'}],
};
const goodShift = {action:'create',question:'none',startDate:null,overrides:[],groups:[
  {kind:'night',days:2,start:null,end:null}, {kind:'off',days:5,start:null,end:null},
]};
const provider = value => Response.json({ model:BAMT_CLAUDE_MODEL, stop_reason:'end_turn',
  content:[{type:'text',text:JSON.stringify(value)}] });
const setup = t => {
  const DB = openDatabase();
  t.after(()=>DB.close());
  const env = {DB, BAMT_TEST_NOW:'2026-11-27T06:30:00.000Z', ANTHROPIC_API_KEY:fixtureCredential};
  async function request(path, method = 'GET', body, token) {
    const response = await worker.fetch(new Request('http://bamt.test/api/' + path, {method,
      headers:{'content-type':'application/json', ...(token && {authorization:'Bearer ' + token})},
      ...(body && {body:JSON.stringify(body)}),
    }),env);
    return {status:response.status, data:await response.json()};
  }
  const guest = async () => (await request('sessions','POST')).data.token;
  return {env,request,guest};
};

test('model access checks the precise authenticated Anthropic endpoint and reports only safe metadata', async () => {
  const result = await bamtClaudeModelAccess({ANTHROPIC_API_KEY:fixtureCredential},async(url, options)=>{
    assert.equal(url,'https://api.anthropic.com/v1/models/claude-sonnet-5-5');
    assert.equal(new Headers(options.headers).get('x-api-key'), fixtureCredential);
    assert.equal(new Headers(options.headers).get('authorization'), null);
    assert.equal(options.headers['anthropic-version'],'2026-10-21');
    assert.equal(options.redirect,'manual');
    return Response.json({id:BAMT_CLAUDE_MODEL});
  });
  assert.deepEqual(result,{ok:true,model:BAMT_CLAUDE_MODEL});
  assert.deepEqual(await bamtClaudeModelAccess({},async()=>assert.fail('no key must make no request')),{ok:false,code:'unconfigured'});
});

test('F2 V11 rejects a model exclusion attached to another food or negated by the user', () => {
  for (const input of ['생선은 좋아요, 돼지고기는 빼주세요','생선은 싫지 않아요']) {
    const wrong = {...goodMeal,excluded:[{food:'생선',source:input}]};
    assert.equal(bamtClaudeMeal(wrong,input,parseHybridMealIntent(input),[]),null);
  }
});

test('consented Claude meal is structured, minimizes outbound data and preserves allergies', async t => {
  const {env,request,guest} = setup(t);
  let calls = 0;
  env.BAMT_CLAUDE_FETCH = async (url, options) => {
    calls++;
    assert.equal(url,'https://api.anthropic.com/v1/messages');
    assert.equal(new Headers(options.headers).get('x-api-key'),fixtureCredential);
    assert.equal(new Headers(options.headers).get('authorization'),null);
    const payload = JSON.parse(options.body);
    assert.equal(payload.model,BAMT_CLAUDE_MODEL);
    assert.equal(payload.thinking.type,'between_tools');
    assert.equal(payload.output_config.format.type,'json_schema');
    assert.equal(payload.output_config.format.schema.additionalProperties,false);
    assert.deepEqual(JSON.parse(payload.messages[0].content),{input:mealText});
    return provider(goodMeal);
  };
  const token = await guest();
  const catalog = (await request('catalog')).data;
  assert.equal(catalog.foods.length,241);
  assert.equal(catalog.aiAvailable,true);
  assert.ok(!JSON.stringify(catalog).includes(fixtureCredential));
  const body = {stateText:mealText,allergyStatus:'specified',allergens:['땅콩'],expectedRevision:0,modelConsent:true};
  const result = await request('meal-design','POST',body,token);
  assert.equal(result.status,200);
  assert.equal(result.data.profile.mealDesign.modelStatus,'claude');
  assert.deepEqual(result.data.profile.preferences.allergens,['땅콩']);
  assert.ok(result.data.profile.mealDesign.conditions.avoidIngredients.includes('생선'));
  assert.ok(!JSON.stringify(result.data).includes(mealText));
  assert.equal(calls,1);
  assert.equal((await request('meal-design','POST',{stateText:'기본으로',expectedRevision:0},token)).status,409);
  assert.equal(calls,1);
});

test('structured Claude preview leaves the saved cycle alone and preserves the known overnight clocks', async t => {
  const {env,request,guest} = setup(t);
  const text = '야간 2일하고 5일 휴무야';
  env.BAMT_CLAUDE_FETCH = async (_url,options) => {
    const payload = JSON.parse(JSON.parse(options.body).messages[0].content);
    assert.deepEqual(Object.keys(payload).sort(),['currentPattern','input','today']);
    assert.equal(payload.input,text);
    assert.equal(payload.today,'2026-11-27');
    return provider(goodShift);
  };
  const token = await guest();
  const before = await request('account','GET',undefined,token);
  const {status,data} = await request('parse','POST',{text,modelConsent:true},token);
  assert.equal(status,200);
  assert.equal(data.modelStatus,'claude');
  assert.deepEqual(data.pattern.cycle.map(day=>day.kind),['night','night','off','off','off','off','off']);
  assert.deepEqual(data.pattern.cycle[0],{kind:'night',start:'19:00',end:'07:00'});
  assert.equal(data.reference,true);
  assert.deepEqual((await request('account','GET',undefined,token)).data.pattern,before.data.pattern);
});

test('privacy screening, invalid output and upstream refusal cannot write a draft meal or expose upstream data', async t => {
  const {env,request,guest} = setup(t);
  const token = await guest();
  let calls = 0;
  env.BAMT_CLAUDE_FETCH = async () => { calls++; return Response.json({secret:'never show'}, {status:429}); };
  const noConsent = await request('parse','POST',{text:'야간 2일하고 5일 휴무야'},token);
  assert.equal(noConsent.status,200);
  assert.equal(calls,0);
  const blocked = await request('meal-design','POST',{stateText:'연락처는 010-1234-5678 예요',modelConsent:true},token);
  assert.equal(blocked.status,503);
  assert.equal(blocked.data.error.code,'local_analysis_needed');
  assert.equal(calls,0);
  const failed = await request('meal-design','POST',{stateText:mealText,modelConsent:true},token);
  assert.equal(failed.status,503);
  assert.equal(calls,1);
  assert.ok(!JSON.stringify(failed.data).includes('never show'));
  assert.equal((await request('account','GET',undefined,token)).data.profile.mealDesign,undefined);
  env.BAMT_CLAUDE_FETCH = async () => provider({...goodMeal,excluded:[{food:'새우',source:'생선은 빼 주세요'}]});
  assert.equal((await request('meal-design','POST',{stateText:mealText,modelConsent:true},token)).status,503);
  const local = await request('meal-design','POST',{stateText:mealText,nlp:{version:1,domain:'meal',labels:['diet']}},token);
  assert.equal(local.status,200);
  assert.equal(local.data.profile.mealDesign.goal,'diet');
  assert.notEqual(local.data.profile.mealDesign.modelStatus,'claude');
});

test('Claude clarification wins over an actionable local draft for a contradictory schedule', async t => {
  const {env,request,guest} = setup(t);
  env.BAMT_CLAUDE_FETCH = async () => provider({action:'clarify',question:'conflict',startDate:null,groups:[],overrides:[]});
  const token = await guest();
  const answer = await request('parse','POST',{text:'오늘 휴무와 야간 둘 다 넣어 주세요.',modelConsent:true},token);
  assert.equal(answer.status,200);
  assert.equal(answer.data.requestType,'clarify');
  assert.deepEqual(answer.data.pattern,{});
});

test('provider failure logs include only a controlled domain, category and status', async t => {
  const warn=t.mock.method(console,'warn',()=>{});
  const result=await bamtClaudeExtract({ANTHROPIC_API_KEY:fixtureCredential},'meal',mealText,{},async()=>
    Response.json({error:{message:'an upstream body containing '+fixtureCredential}},{status:401}));
  assert.deepEqual(result,{ok:false,code:'authentication'});
  assert.deepEqual(warn.mock.calls.map(call=>JSON.parse(call.arguments[0])),[
    {event:'bamt_claude_messages_failed',domain:'meal',code:'authentication',upstreamStatus:401}
  ]);
});

test('worker-native fetch keeps its global receiver for model and Messages requests', async t => {
  t.mock.method(globalThis,'fetch',function(url) {
    assert.equal(this,globalThis);
    return url.includes('/models/') ? Response.json({id:BAMT_CLAUDE_MODEL}) : provider(goodMeal);
  });
  const env={ANTHROPIC_API_KEY:fixtureCredential};
  assert.equal((await bamtClaudeModelAccess(env)).ok,true);
  assert.equal((await bamtClaudeExtract(env,'meal',mealText)).ok,true);
});

test('internal transport messages are classified without recording their content', async t => {
  const warn=t.mock.method(console,'warn',()=>{});
  const failure=await bamtClaudeExtract({ANTHROPIC_API_KEY:fixtureCredential},'meal',mealText,{},async()=>{
    throw new TypeError('Illegal invocation: '+fixtureCredential);
  });
  assert.deepEqual(failure,{ok:false,code:'connection'});
  assert.deepEqual(JSON.parse(warn.mock.calls[0].arguments[0]),{event:'bamt_claude_messages_failed',domain:'meal',
    code:'connection',upstreamStatus:null,failureKind:'runtime_receiver'});
});

test('a malformed production secret is rejected before creating an outbound header', async t => {
  const warn=t.mock.method(console,'warn',()=>{});
  const result=await bamtClaudeExtract({ANTHROPIC_API_KEY:fixtureCredential+'\ninvalid'},'meal',mealText,{},
    async()=>assert.fail('malformed credentials must not reach fetch'));
  assert.deepEqual(result,{ok:false,code:'authentication'});
  assert.deepEqual(JSON.parse(warn.mock.calls[0].arguments[0]),{event:'bamt_claude_messages_failed',domain:'meal',
    code:'authentication',upstreamStatus:null,failureKind:'credential_format'});
});

test('Worker-compatible manual redirects never forward the Anthropic authorization', async t => {
  const warn=t.mock.method(console,'warn',()=>{});
  let calls=0;
  const result=await bamtClaudeExtract({ANTHROPIC_API_KEY:fixtureCredential},'meal',mealText,{},async(url,options)=>{
    assert.equal(++calls,1);
    assert.equal(url,'https://api.anthropic.com/v1/messages');
    assert.equal(options.redirect,'manual');
    return new Response(null,{status:307,headers:{location:'https://example.test/redirect'}});
  });
  assert.deepEqual(result,{ok:false,code:'redirect'});
  assert.deepEqual(JSON.parse(warn.mock.calls[0].arguments[0]),{event:'bamt_claude_messages_failed',domain:'meal',
    code:'redirect',upstreamStatus:307});
});

test('a spicy or fried category in Claude exclusions becomes the matching flag instead of rejecting the whole analysis', () => {
  const text = '요즘 다이어트 중인데 단백질은 충분히 먹고 싶고 매운 음식은 빼주세요.';
  const local = parseHybridMealIntent(text, null, []);
  const result = bamtClaudeMeal({goal:'diet', highProtein:true, size:null, preferred:[], allergies:[], mild:false, noFried:false,
    excluded:[{food:'매운 음식', source:'매운 음식은 빼주세요'}]}, text, local, []);
  assert.equal(result?.provider, 'anthropic');
  assert.equal(result.goal, 'diet');
  assert.equal(result.conditions.protein, 'high');
  assert.equal(result.conditions.spice, 'mild');
  assert.deepEqual(result.conditions.avoidIngredients, []);
  const fried = bamtClaudeMeal({goal:'balanced', highProtein:false, size:null, preferred:[], allergies:[], mild:false, noFried:false,
    excluded:[{food:'튀김', source:'튀김은 빼 주세요'}]}, '튀김은 빼 주세요', parseHybridMealIntent('튀김은 빼 주세요', null, []), []);
  assert.equal(fried?.conditions.avoidFried, true);
  // The quote must still be a real exclusion from the input.
  assert.equal(bamtClaudeMeal({goal:'balanced', highProtein:false, size:null, preferred:[], allergies:[], mild:false, noFried:false,
    excluded:[{food:'매운 음식', source:'매운 음식도 괜찮아요'}]}, '매운 음식도 괜찮아요', parseHybridMealIntent('매운 음식도 괜찮아요', null, []), []), null);
});

test('H2: a complete cycle without clock times becomes a flagged draft instead of a fallback', async t => {
  const {env,request,guest} = setup(t);
  env.BAMT_CLAUDE_FETCH = async () => provider({action:'create',question:'times',startDate:null,overrides:[],groups:[
    {kind:'day',days:3,start:null,end:null},{kind:'evening',days:2,start:null,end:null},{kind:'off',days:2,start:null,end:null},
  ]});
  const token = await guest();
  const {status,data} = await request('parse','POST',{text:'주간 3일, 오후 2일, 휴무 2일',modelConsent:true},token);
  assert.equal(status,200);
  assert.equal(data.modelStatus,'claude');
  assert.deepEqual(data.pattern.cycle.map(day=>day.kind),['day','day','day','evening','evening','off','off']);
  assert.ok(data.pattern.cycle.filter(day=>day.kind !== 'off').every(day=>day.start && day.end));
  assert.equal(data.reference,true,'times taken from a reference are flagged for confirmation');
  assert.match(data.note,/저장 전에 확인/);
});

test('H2: "4조 2교대" asks for the actual order with the template as an example and proposes nothing', async t => {
  const {env,request,guest} = setup(t);
  env.BAMT_CLAUDE_FETCH = async () => provider({action:'clarify',question:'cycle',startDate:null,groups:[],overrides:[]});
  const token = await guest();
  for (const body of [{text:'4조 2교대예요.',modelConsent:true},{text:'사조 이교대로 일해요.'}]) {
    const {status,data} = await request('parse','POST',body,token);
    assert.equal(status,200);
    assert.equal(data.requestType,'clarify');
    assert.equal(data.pattern.cycle,undefined,'no cycle is confirmed for an ambiguous rotation');
    assert.match(data.questions[0],/4조 2교대는 사업장마다/);
    assert.match(data.questions[0],/주간 2일, 휴무 2일, 야간 2일, 휴무 2일/);
  }
});
