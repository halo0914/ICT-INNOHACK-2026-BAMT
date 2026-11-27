import { createEmbedder } from './nlp-runtime.mjs';

const embed = createEmbedder();
self.addEventListener('message', async ({ data }) => {
  const { id, texts } = data;
  try {
    const vectors = await embed(texts);
    self.postMessage({ id, vectors }, vectors.map(vector => vector.buffer));
  } catch {
    // Never include the user's sentence or runtime exception details in telemetry.
    self.postMessage({ id, failed: true });
  }
});
