// Unit: the seed is loaded once and is not duplicated on a second open (idempotent startup).
import { test, expect } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { openDb, SEED } = createRequire(import.meta.url)('../src/db.js');

test('seed loads every room once', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'db-')), 'a.sqlite');
  openDb(file).close();
  const db = openDb(file);
  expect(db.prepare('SELECT COUNT(*) n FROM salas').get().n).toBe(SEED.length);
  db.close();
});
