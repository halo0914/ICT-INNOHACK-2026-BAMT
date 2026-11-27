import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ANCHORS } from '../web/nlp-intents.mjs';

test('held-out evaluation corpus is frozen and independent of classifier prototypes', async () => {
  const raw = (await readFile(new URL('./nlp-evaluation-cases.json', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
  const sha256 = createHash('sha256').update(raw).digest('hex');
  assert.equal(sha256, '06f8a75447084a4f4edf448ccc410fda1473ec53e87cf22458f5687ac0960c1b');
  const corpus = JSON.parse(raw);
  const normalize = text => text.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  const input = [...corpus.meal, ...corpus.shift].map(([, sentence]) => normalize(sentence));
  const references = Object.values(ANCHORS).flatMap(domain => Object.values(domain).flat()).map(normalize);
  assert.ok(corpus.meal.length >= 50 && corpus.shift.length >= 50);
  assert.equal(new Set(input).size, input.length);
  assert.ok(references.every(text => !input.includes(text)));
});
