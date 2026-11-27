import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { foodPhotos, heroPhoto, mealPhotoFor } from '../web/food-images.js';
import worker from '../dist/server/index.js';

test('each menu has a unique catalog example and every hosted variant is WebP', async () => {
  const response = await worker.fetch(new Request('http://bamt.test/api/catalog'), {});
  const { meals } = await response.json();
  assert.equal(foodPhotos.length, meals.length + 1);
  assert.equal(heroPhoto.mealId, null);
  const urls = new Set();
  for (const photo of foodPhotos) {
    assert.ok(photo.alt && photo.author && photo.checkedOn && photo.licenseUrl);
    assert.equal(photo.commercialUse && photo.editable, true);
    if (photo.kind === 'real') assert.match(photo.originalMedia, /^https:\/\//);
    for (const variant of [photo.small, photo.large]) {
      assert.ok(!urls.has(variant.path), variant.path);
      const result = await worker.fetch(new Request('http://bamt.test' + variant.path), {});
      assert.equal(result.status, 200);
      assert.equal(result.headers.get('content-type'), 'image/webp');
      const bytes = Buffer.from(await result.arrayBuffer());
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
      assert.deepEqual(bytes, await readFile(new URL('../web' + variant.path, import.meta.url)));
      urls.add(variant.path);
    }
  }
  for (const meal of meals) assert.equal(meal.image, mealPhotoFor(meal.id).large.path);
});
