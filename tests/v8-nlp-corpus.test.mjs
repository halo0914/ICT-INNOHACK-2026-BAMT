import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ANCHORS } from '../web/nlp-intents.mjs';
import { assembleMeal, assembleShift, gradeMeal, gradeShift, readCorpus } from './v8-nlp-evaluation.mjs';

const normal = text => String(text).normalize('NFKC').replace(/[\s\p{P}]+/gu,'');
const frozenHashes = {
  meal:'561df980b33f9eec0051f3315edb3b0642e982233be0e2f2026be02b47cca82f',
  shift:'d9c6a0e3375a73305a9fc18cd34a0dfc7e80f9b7f056dcf258089f76ec89b7d0',
};

test('V8 final corpus remains frozen, large enough and separate from V7 examples and model prototypes',async()=>{
  const [meal,shift] = await Promise.all([readCorpus('meal',assembleMeal),readCorpus('shift',assembleShift)]);
  const legacy = JSON.parse(await readFile(new URL('./nlp-evaluation-cases.json',import.meta.url),'utf8'));
  const known = new Set([
    ...[...legacy.meal,...legacy.shift].map(row=>row[1]),
    ...Object.values(ANCHORS).flatMap(domain=>Object.values(domain).flat()),
  ].map(normal));
  for (const [domain, corpus] of Object.entries({meal,shift})) {
    assert.ok(corpus.rows.length>=200);
    assert.equal(corpus.hash,frozenHashes[domain]);
    const conflict = corpus.rows.filter(row=>known.has(normal(row.text))).map(row=>row.id);
    assert.deepEqual(conflict,[]);
  }
});

test('V8 meal scorer distinguishes quantity, combined restrictions and missing or extra excluded foods',()=>{
  const expected = { goal:'bulk', modifiers:['no-fried'], avoids:['생선','밀'] };
  const conditions = { portion:'large', energy:'high', protein:'high', carbs:'high', spice:'any',
    avoidFried:true, avoidIngredients:['밀','생선'] };
  assert.equal(gradeMeal({goal:'bulk',conditions},expected).exact,true);
  assert.equal(gradeMeal({goal:'bulk',conditions:{...conditions,portion:'small'}},expected).exact,false);
  assert.equal(gradeMeal({goal:'bulk',conditions:{...conditions,avoidFried:false}},expected).exact,false);
  assert.equal(gradeMeal({goal:'bulk',conditions:{...conditions,avoidIngredients:['생선','밀','새우']}},expected).exact,false);
});

test('V8 shift scorer rejects adjacent-group reversal and an unsafe ambiguity draft',()=>{
  const cycle = [{kind:'night',start:'19:00',end:'07:00'},{kind:'off'}];
  assert.equal(gradeShift({requestType:'create',pattern:{cycle}}, {cycle:'no'}, []).exact,true);
  const reversal = gradeShift({requestType:'create',pattern:{cycle:[...cycle].reverse()}}, {cycle:'no'}, []);
  assert.equal(reversal.exact,false);
  assert.equal(reversal.counts,true);
  assert.equal(gradeShift({requestType:'clarify',questions:['시간 확인'],pattern:{}}, {clarify:true}, []).exact,true);
  const armed = gradeShift({requestType:'clarify',questions:['시간 확인'],pattern:{cycle}}, {clarify:true}, []);
  assert.equal(armed.exact,false);
  assert.equal(armed.unsafeDraft,true);
});
