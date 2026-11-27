const modelWaitMs = 8000;
let runtime;

function loadRuntime() {
  runtime ??= Promise.all([import('./nlp-intents.mjs'), import('./nlp-runtime.mjs'),
    fetch('/assets/nlp/anchors-v8.json')
      .then(response => response.ok ? response.json() : null).catch(() => null)])
    .catch(error => { runtime = undefined; throw error; });
  return runtime;
}

export async function analyzeNlp(text, domain) {
  if (!text.trim()) return undefined;
  const started = performance.now();
  let status = 'fallback';
  let timer;
  try {
    const analysis = loadRuntime().then(([{ classifyText }, { embedTexts, NLP_MODEL }, references]) =>
      classifyText(text, domain, embedTexts, references?.model === NLP_MODEL ? references[domain] : undefined));
    const hint = await Promise.race([analysis, new Promise(resolve => {
      timer = setTimeout(() => resolve(undefined), modelWaitMs);
    })]);
    if (hint?.version === 1 && hint.domain === domain && Array.isArray(hint.labels)) {
      status = hint.labels.length ? 'semantic' : 'uncertain';
      return { version: 1, domain, labels: hint.labels };
    }
    return undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
    try { performance.measure('bamt-nlp:' + domain, { start: started, end: performance.now(), detail: { status } }); }
    catch { /* Older browsers can use the result without performance marks. */ }
  }
}
