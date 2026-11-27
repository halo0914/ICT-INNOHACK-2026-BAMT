import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { foodPhotos, heroPhoto, mealPhotoFor } from '../web/food-images.js';
import worker from '../dist/server/index.js';

test('legacy menu mappings restore the original photographs and components have unique WebPs', async () => {
  const response = await worker.fetch(new Request('http://bamt.test/api/catalog'), {});
  const { meals, foods } = await response.json();
  assert.equal(foodPhotos.length, meals.length + 1);
  assert.equal(heroPhoto.mealId, null);
  const urls = new Set();
  for (const photo of foodPhotos) {
    assert.ok(photo.alt && photo.author && photo.checkedOn && photo.licenseUrl);
    assert.equal(photo.commercialUse && photo.editable, true);
    assert.equal(photo.kind, 'generated');
    assert.equal(photo.small.path, photo.large.path);
    const result = await worker.fetch(new Request('http://bamt.test' + photo.large.path), {});
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), await readFile(new URL('../web' + photo.large.path, import.meta.url)));
    urls.add(photo.large.path);
  }
  assert.equal(urls.size, 6);
  for (const meal of meals) assert.equal(meal.image, mealPhotoFor(meal.id).large.path);
  assert.ok(foods.length >= 70);
  const illustrated = foods.filter(food => food.image);
  assert.equal(illustrated.length, 15);
  assert.ok(foods.filter(food => !food.image).every(food => food.image === null));
  for (const food of illustrated) {
    assert.ok(!urls.has(food.image), food.image);
    const result = await worker.fetch(new Request('http://bamt.test' + food.image), {});
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('content-type'), 'image/webp');
    assert.equal(Buffer.from(await result.arrayBuffer()).toString('ascii', 8, 12), 'WEBP');
    urls.add(food.image);
  }
});
