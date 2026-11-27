import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import {openDatabase} from '../server/local-db.mjs';
import {mealPartPermitted} from '../server/meal-design.mjs';

const levels = {
  area:['busan-gangseo','busan-saha'],
  mode:['home','pickup'],
  address:['none','saved'],
  goal:['diet','bulk','balanced'],
  allergy:['none','one','multiple'],
  subscription:['new','active','paused'],
  provider:['local','mock401']
};
const names=Object.keys(levels);
const pairGroups=names.flatMap((name,i)=>names.slice(i+1).map(other=>[name,other]));
const groups=[...pairGroups,['mode','allergy','subscription']];
const possibilities=names.reduce((items,name)=>items.flatMap(item=>levels[name].map(value=>({...item,[name]:value}))),[{}]);
const keys=(row,selected)=>selected.map(group=>group.map(name=>name+'='+row[name]).join(','));
const goals={diet:'감량 중이에요',bulk:'벌크업 중이고 튀김은 빼 주세요',balanced:'기본으로 주세요'};
const allergies={none:[],one:['달걀'],multiple:['달걀','땅콩']};

function coveringRows() {
  const remaining=new Set(possibilities.flatMap(row=>keys(row,groups)));
  const candidates=possibilities.map(row=>({row,keys:keys(row,groups)}));
  const picked=[];
  while (remaining.size) {
    let choice, most=0;
    for(const x of candidates){
      const count=x.keys.filter(key=>remaining.has(key)).length;
      if(count>most){choice=x;most=count;}
    }
    assert.ok(choice);
    picked.push(choice.row);
    for(const key of choice.keys)remaining.delete(key);
  }
  return picked;
}

async function runCase(row) {
  const db=openDatabase();
  let token, providerCalls=0;
  const env={DB:db,BAMT_TEST_NOW:'2026-11-27T06:30:00.000Z',ANTHROPIC_API_KEY:'synthetic-fixture',
    BAMT_CLAUDE_FETCH:async()=>{providerCalls++;return new Response(null,{status:401});}};
  async function request(path,method='GET',body,status=200){
    const response=await worker.fetch(new Request('http://bamt.test/api/'+path,{method,
      headers:{...(token&&{authorization:'Bearer '+token}),...(body&&{'content-type':'application/json'})},
      ...(body&&{body:JSON.stringify(body)})}),env);
    const result=await response.json();
    assert.equal(response.status,status,JSON.stringify({row,path,code:result.error?.code}));
    return result;
  }
  try{
    token=(await request('sessions','POST',null,201)).token;
    const catalog=await request('catalog');
    const area=catalog.areas.find(x=>x.id===row.area);
    const address={label:'QA',base:'부산광역시 가상로 18',detail:'A',instructions:''};
    await request('account','PATCH',{
      profile:{areaId:row.area,mode:row.mode,
        receiptSchedule:{mode:'linked'},
        ...(row.mode==='pickup'&&{pickupId:area.pickups[0].id}),
        ...(row.address==='saved'&&{deliveryAddress:address})},
      pattern:{templateId:'custom',startDate:'2026-11-28',cycle:[
        {kind:'night',start:'23:10',end:'08:00'},{kind:'off'}
      ]}
    });
    // Since V10 (H4) home delivery needs a saved address before subscribing.
    const receivable=row.mode==='pickup'||row.address==='saved';
    const subscription=receivable?row.subscription:'new';
    if(row.subscription!=='new'&&!receivable){
      const refused=await request('subscription','POST',{planId:'post',useMealDesign:true},422);
      assert.equal(refused.error.code,'no_address');
    }
    if(subscription!=='new'){
      await request('subscription','POST',{planId:'post',useMealDesign:true},201);
      if(subscription==='paused')await request('subscription','PATCH',{status:'paused'});
    }
    const before=await request('account');
    const appliedAllergies=allergies[row.allergy];
    const body={stateText:goals[row.goal],allergyStatus:appliedAllergies.length?'specified':'none',allergens:appliedAllergies};
    if(row.provider==='mock401'){
      await request('meal-design','POST',{...body,modelConsent:true},503);
      const afterFailure=await request('account');
      assert.deepEqual(afterFailure.profile.mealDesign,before.profile.mealDesign);
      assert.deepEqual(afterFailure.orders,before.orders);
    }
    const design=await request('meal-design','POST',body);
    const reread=await request('account');
    assert.equal(reread.profile.mealDesign.goal,row.goal);
    assert.deepEqual(reread.profile.preferences.allergens,appliedAllergies);
    assert.equal(reread.profile.deliveryAddress?.base,row.address==='saved'?address.base:undefined);
    assert.deepEqual(reread.pattern,before.pattern);
    assert.deepEqual(reread.weekly,design.weekly);
    assert.equal(new Set(reread.orders.map(x=>x.id)).size,reread.orders.length);
    assert.equal(providerCalls,row.provider==='mock401'?1:0);
    if(subscription!=='new')assert.equal(reread.subscription.status,subscription);
    const quote=await request('quote?planId=post&useMealDesign=true');
    if(!receivable){
      assert.equal(quote.pricing,null);
      assert.equal(quote.blocked.code,'no_address');
    }else if(quote.blocked){
      assert.equal(quote.pricing,null);
      assert.equal(quote.planned,0);
    }else{
      assert.equal(quote.pricing.pickupDiscount,row.mode==='pickup'?1500:0);
      assert.equal(quote.pricing.amount,quote.pricing.baseAmount-quote.pricing.pickupDiscount);
    }
    for(const order of [...reread.orders,...reread.weekly.flatMap(x=>x.deliveries)].filter(x=>x.status==='planned'&&x.design)){
      const active=order.design.parts.filter(x=>!order.design.excludedIds.includes(x.foodId));
      assert.ok(active.every(part=>mealPartPermitted(part,reread.profile.preferences)));
      assert.ok(active.every(part=>catalog.foods.some(food=>food.id===part.foodId)));
      assert.ok(active.every(part=>part.servingGrams>0));
      assert.ok(order.design.totals.weight>=active.reduce((n,part)=>n+part.servingGrams,0)-0.11);
    }
  }finally{db.close();}
}

test('QA-COMB-01 all pairs and all mode-allergy-subscription triples exercise real Worker and SQLite state',async t=>{
  const rows=coveringRows();
  const pairCount=new Set(possibilities.flatMap(row=>keys(row,pairGroups))).size;
  const tripleCount=new Set(possibilities.flatMap(row=>keys(row,[groups.at(-1)]))).size;
  assert.equal(new Set(rows.flatMap(row=>keys(row,groups))).size,pairCount+tripleCount);
  for(const row of rows)await runCase(row);
  t.diagnostic(JSON.stringify({executed:rows.length,fullProduct:possibilities.length,pairs:pairCount,highRiskTriples:tripleCount,
    fakeProviderOnly:true,failures:0}));
});
