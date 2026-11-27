export const NLP_MODEL = 'potion-ko-i8-73908c3';
export const NLP_ASSET = NLP_MODEL + '.bin';
const MODEL_REVISION = '73908c3438cf03b6a01bcb9611d62b23d0726f08';
const DIMENSIONS = 256;
const MAGIC = 'BAMTNLP7';
const MAX_CHARACTERS = 512;
const MAX_BATCH = 512;
const REQUEST_TIMEOUT = 15000;

async function fetchModelAsset(name) {
  const response = await fetch(new URL('./assets/nlp/' + name, import.meta.url), { cache: 'force-cache' });
  if (!response.ok) throw new Error('NLP_MODEL_DOWNLOAD');
  return response.arrayBuffer();
}

function compileVocabulary(tokens) {
  const root = new Map();
  const lexical = new Uint8Array(tokens.length);
  let minimum = 0;
  for (const [id, [piece, score]] of tokens.entries()) {
    if (!piece || !Number.isFinite(score)) throw new Error('NLP_MODEL_VOCABULARY');
    lexical[id] = /[\p{L}\p{N}]/u.test(piece) ? 1 : 0;
    minimum = Math.min(minimum, score);
    let children = root;
    let node;
    for (const character of piece) {
      if (!children.has(character)) children.set(character, { children: new Map(), id: -1, score: 0 });
      node = children.get(character);
      children = node.children;
    }
    node.id = id;
    node.score = score;
  }
  return { root, lexical, unknownScore: minimum - 10 };
}

function parseAsset(asset) {
  const bytes = ArrayBuffer.isView(asset)
    ? new Uint8Array(asset.buffer, asset.byteOffset, asset.byteLength)
    : new Uint8Array(asset);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decode = new TextDecoder();
  if (bytes.length < 12 || decode.decode(bytes.subarray(0, 8)) !== MAGIC) throw new Error('NLP_MODEL_FORMAT');
  const headerEnd = 12 + view.getUint32(8, true);
  if (headerEnd > bytes.length) throw new Error('NLP_MODEL_LENGTH');
  const meta = JSON.parse(decode.decode(bytes.subarray(12, headerEnd)));
  if (meta.revision !== MODEL_REVISION || meta.dimensions !== DIMENSIONS || !Array.isArray(meta.tokens)) {
    throw new Error('NLP_MODEL_VERSION');
  }
  const count = meta.tokens.length;
  const scalesEnd = headerEnd + count * Float32Array.BYTES_PER_ELEMENT;
  if (!count || scalesEnd + count * DIMENSIONS !== bytes.length) throw new Error('NLP_MODEL_LENGTH');
  const scales = new Float32Array(count);
  for (let row = 0; row < count; row++) {
    const scale = view.getFloat32(headerEnd + row * Float32Array.BYTES_PER_ELEMENT, true);
    if (!Number.isFinite(scale) || scale <= 0) throw new Error('NLP_MODEL_SCALE');
    scales[row] = scale;
  }
  const weights = new Int8Array(bytes.buffer, bytes.byteOffset + scalesEnd, count * DIMENSIONS);
  return { ...compileVocabulary(meta.tokens), scales, weights };
}

function normalizedSentence(text) {
  // XLM-R Unigram Metaspace and the source tokenizer's ASCII punctuation splitting.
  const sentence = text.normalize('NFKC')
    .replace(/[!-/:-@\[-`{-~]/gu, ' $& ')
    .replace(/\s+/gu, ' ').trim();
  return sentence ? Array.from('▁' + sentence.replaceAll(' ', '▁')) : [];
}

function tokenize(text, model) {
  const characters = normalizedSentence(text);
  const length = characters.length;
  const scores = new Float64Array(length + 1).fill(-Infinity);
  const previous = new Int32Array(length + 1);
  const chosen = new Int32Array(length + 1).fill(-1);
  scores[0] = 0;
  const consider = (from, to, token, score) => {
    const candidate = scores[from] + score;
    if (candidate > scores[to]) {
      scores[to] = candidate;
      previous[to] = from;
      chosen[to] = token;
    }
  };
  for (let start = 0; start < length; start++) {
    let children = model.root;
    let hasSingleCharacter = false;
    for (let end = start; end < length; end++) {
      const node = children.get(characters[end]);
      if (!node) break;
      if (node.id >= 0) {
        consider(start, end + 1, node.id, node.score);
        if (end === start) hasSingleCharacter = true;
      }
      children = node.children;
    }
    if (!hasSingleCharacter) consider(start, start + 1, -1, model.unknownScore);
  }
  const tokens = [];
  for (let index = length; index > 0; index = previous[index]) {
    if (chosen[index] >= 0) tokens.push(chosen[index]);
  }
  return tokens.reverse();
}

function embedSentence(model, text) {
  const vector = new Float32Array(DIMENSIONS);
  const tokens = tokenize(text, model);
  if (!tokens.some(id => model.lexical[id])) return vector;
  for (const id of tokens) {
    const scale = model.scales[id];
    const offset = id * DIMENSIONS;
    for (let i = 0; i < DIMENSIONS; i++) vector[i] += model.weights[offset + i] * scale;
  }
  // For a nonempty sentence, normalizing the sum equals normalizing the mean.
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm > 0) for (let i = 0; i < DIMENSIONS; i++) vector[i] /= norm;
  return vector;
}

function validateBatch(texts) {
  if (!Array.isArray(texts) || texts.length > MAX_BATCH
    || texts.some(text => typeof text !== 'string' || text.length > MAX_CHARACTERS)) {
    throw new Error('NLP_INPUT_SIZE');
  }
}

export function createEmbedder(loadAsset = fetchModelAsset) {
  let model;
  return async texts => {
    validateBatch(texts);
    if (!texts.length) return [];
    model ??= Promise.resolve().then(() => loadAsset(NLP_ASSET)).then(parseAsset).catch(error => {
      model = undefined;
      throw error;
    });
    const ready = await model;
    return texts.map(text => embedSentence(ready, text));
  };
}

let worker;
let requestId = 0;
const pending = new Map();

function terminateWorker(code) {
  worker?.terminate();
  worker = undefined;
  for (const request of pending.values()) {
    clearTimeout(request.timeout);
    request.reject(new Error(code));
  }
  pending.clear();
}

function getWorker() {
  if (!worker) {
    const instance = new Worker(new URL('./nlp-worker.mjs', import.meta.url), { type: 'module' });
    instance.addEventListener('message', ({ data }) => {
      const request = pending.get(data.id);
      if (!request) return;
      pending.delete(data.id);
      clearTimeout(request.timeout);
      if (data.failed) request.reject(new Error('NLP_WORKER_INFERENCE'));
      else request.resolve(data.vectors);
    });
    instance.addEventListener('error', () => {
      if (worker === instance) terminateWorker('NLP_WORKER_UNAVAILABLE');
    });
    instance.addEventListener('messageerror', () => {
      if (worker === instance) terminateWorker('NLP_WORKER_MESSAGE');
    });
    worker = instance;
  }
  return worker;
}

export async function embedTexts(texts) {
  validateBatch(texts);
  if (!texts.length) return [];
  const active = getWorker();
  const id = ++requestId;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => terminateWorker('NLP_WORKER_TIMEOUT'), REQUEST_TIMEOUT);
    pending.set(id, { resolve, reject, timeout });
    try {
      active.postMessage({ id, texts });
    } catch {
      clearTimeout(timeout);
      pending.delete(id);
      reject(new Error('NLP_WORKER_REQUEST'));
    }
  });
}
