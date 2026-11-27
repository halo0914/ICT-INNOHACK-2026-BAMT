import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { Readable } from 'node:stream';
import worker from '../dist/server/index.js';
import { openDatabase } from './local-db.mjs';

const database = resolve(process.env.BAMT_DB || '.local/bamt.sqlite');
mkdirSync(dirname(database), { recursive: true });
const DB = openDatabase(database);
const env = { DB, BAMT_AI_API_KEY: process.env.BAMT_AI_API_KEY, OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  BAMT_AI_MODEL: process.env.BAMT_AI_MODEL };
const server = createServer(async (incoming, outgoing) => {
  try {
    const host = `http://127.0.0.1:${server.address().port}`;
    const url = new URL(incoming.url, host);
    if (url.origin !== host) { outgoing.writeHead(400).end(); return; }
    const hasBody = !['GET', 'HEAD'].includes(incoming.method);
    const request = new Request(url, {
      method: incoming.method,
      headers: incoming.headers,
      ...(hasBody ? { body: Readable.toWeb(incoming), duplex: 'half' } : {})
    });
    const response = await worker.fetch(request, env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch {
    if (!outgoing.headersSent) outgoing.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    outgoing.end('잠시 후 다시 시도해 주세요.');
  }
});
server.listen(Number(process.env.PORT ?? 4181), '127.0.0.1', () => {
  console.log(`BAMT http://127.0.0.1:${server.address().port}`);
});
for (const name of ['SIGINT', 'SIGTERM']) {
  process.on(name, () => server.close(() => { DB.close(); process.exit(0); }));
}
