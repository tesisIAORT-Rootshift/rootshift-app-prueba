import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { openDb } = require('../src/db.js');

// Integration against a real file: reopening must not re-seed.
test('opening the same database file twice keeps 11 rooms', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salas-'));
  const file = path.join(dir, 'app.sqlite');
  try {
    openDb(file).close();
    const db = openDb(file);
    expect(db.prepare('SELECT COUNT(*) AS n FROM salas').get().n).toBe(11);
    db.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
