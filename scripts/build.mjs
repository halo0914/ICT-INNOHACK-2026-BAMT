import { readdir, mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { foodPhotos, mealPhotoFor } from '../web/food-images.js';
import { createEmbedder, NLP_ASSET, NLP_MODEL } from '../web/nlp-runtime.mjs';
import { buildAnchorVectors } from '../web/nlp-intents.mjs';

const path = name => new URL('../' + name, import.meta.url);
const type = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream'
};
const assets = {};
async function addAssets(directory, prefix = '') {
  for (const item of await readdir(path(directory), { withFileTypes: true })) {
    if (item.isDirectory()) { await addAssets(directory + '/' + item.name, prefix + '/' + item.name); continue; }
    const mime = type[extname(item.name)];
    if (!item.isFile() || !mime) continue;
    const route = prefix + '/' + item.name;
    assets[route] = [mime, (await readFile(path(directory + '/' + item.name))).toString('base64')];
  }
}
await addAssets('web');
const embedReference = createEmbedder(() => readFile(path('web/assets/nlp/' + NLP_ASSET)));
const reference = { model: NLP_MODEL };
for (const domain of ['meal','shift']) {
  const vectors = await buildAnchorVectors(domain, embedReference);
  reference[domain] = vectors.map(vector => Array.from(vector));
}
assets['/assets/nlp/anchors-v8.json'] = [type['.json'], Buffer.from(JSON.stringify(reference)).toString('base64')];
for (const photo of foodPhotos) {
  for (const variant of [photo.small, photo.large].filter(Boolean)) {
    if (!assets[variant.path]) throw new Error(`Missing food asset ${photo.id}: ${variant.path}`);
  }
}
const json = async name => JSON.parse(await readFile(path('data/' + name + '.json'), 'utf8'));
const meals = (await json('meals')).map(meal => ({ ...meal, image: mealPhotoFor(meal.id)?.large?.path ?? null }));
const foods = await json('foods');
for (const food of foods) {
  if (food.image && !assets[food.image]) throw new Error(`Missing component image for ${food.id}`);
}
const catalog = { ...(await json('regions')), meals, foods };
const units = ['web/nlp-contract', ...['schedule', 'recommend', 'language', 'meal-design', 'claude', 'meal-orders', 'account', 'api'].map(name => 'server/' + name)];
const code = await Promise.all(units.map(async name => {
  const source = await readFile(path(name + '.mjs'), 'utf8');
  // The audited Worker uses Web APIs only. Bundle sibling named imports into one entry.
  return source.replace(/^import \{[^}]+\} from '\.\/[\w-]+\.mjs';\r?\n/gm, '')
    .replace(/^export (?!default\b)/gm, '');
}));
await mkdir(path('dist/server'), { recursive: true });
const entry = path('dist/server/index.js');
await writeFile(entry, 'const BAMT_CATALOG = ' + JSON.stringify(catalog) +
  ';\nconst BAMT_ASSETS = ' + JSON.stringify(assets) + ';\n' + code.join('\n\n'));
execFileSync(process.execPath, ['--check', fileURLToPath(entry)], { stdio: 'inherit' });
console.log('BAMT Worker prepared with ' + catalog.areas.length + ' areas, ' + catalog.meals.length +
  ' meals and ' + Object.keys(assets).length + ' assets.');
