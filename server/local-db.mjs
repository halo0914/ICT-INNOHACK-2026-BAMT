import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(path = ':memory:') {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
  db.exec(readFileSync(new URL('../drizzle/0000_bamt.sql', import.meta.url), 'utf8'));
  return {
    close: () => db.close(),
    prepare(sql) {
      const prepared = db.prepare(sql);
      return {
        bind(...values) {
          return {
            first: async () => prepared.get(...values) ?? null,
            run: async () => ({ success: true, meta: { changes: prepared.run(...values).changes } })
          };
        }
      };
    }
  };
}
