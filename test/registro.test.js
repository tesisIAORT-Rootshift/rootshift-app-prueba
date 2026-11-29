// Integration over real HTTP with an in-memory database; each test gets a fresh app (and rate limiter).
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { openDb } = require('../src/db.js');
const { createApp } = require('../src/app.js');

let db, server, base;
beforeEach(async () => {
  db = openDb(':memory:');
  server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(async () => {
  await new Promise((r) => server.close(r));
  db.close();
});

const post = (body, raw = false) =>
  fetch(`${base}/api/registro`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: raw ? body : JSON.stringify(body),
  });
const count = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
const user = (i) => ({ email: `u${i}@facultad.example`, password: 'clave1234' });

describe('rate limit', () => {
  test('requests 1-20 pass, the 21st gets 429 with the exact body', async () => {
    for (let i = 1; i <= 20; i++) expect((await post({ email: 'bad', password: 'x' })).status).toBe(400);
    const res = await post({ email: 'bad', password: 'x' });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: 'rate_limited',
      field: null,
      message: 'Demasiados intentos. Esperá un minuto e intentá de nuevo.',
    });
  });
});

describe('rate limit window', () => {
  afterEach(() => vi.useRealTimers());
  test('after the window passes the same IP is let through again (400, not 429)', async () => {
    // Only Date is faked so real sockets and timers keep working.
    vi.useFakeTimers({ toFake: ['Date'] });
    for (let i = 1; i <= 20; i++) await post({ email: 'bad', password: 'x' });
    expect((await post({ email: 'bad', password: 'x' })).status).toBe(429);
    vi.advanceTimersByTime(60_001);
    expect((await post({ email: 'bad', password: 'x' })).status).toBe(400);
  });
});

describe('bad_request', () => {
  const expected = { error: 'bad_request', field: null, message: 'La solicitud no es válida.' };
  test('malformed JSON is rejected and creates no row', async () => {
    const res = await post('{"email": ', true);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(expected);
    expect(count()).toBe(0);
  });
  test('a body over 10kb is rejected and creates no row', async () => {
    const res = await post({ ...user(1), padding: 'x'.repeat(11 * 1024) });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual(expected);
    expect(count()).toBe(0);
  });
});

describe('password storage', () => {
  test('stores a scrypt hash, never the password, with a distinct salt per user', async () => {
    const password = 'misma-clave-1';
    expect((await post({ email: 'a@facultad.example', password })).status).toBe(201);
    expect((await post({ email: 'b@facultad.example', password })).status).toBe(201);
    const rows = db.prepare('SELECT password_hash FROM users ORDER BY id').all();
    for (const { password_hash } of rows) {
      expect(password_hash).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
      expect(password_hash).not.toContain(password);
    }
    expect(rows[0].password_hash.split('$')[1]).not.toBe(rows[1].password_hash.split('$')[1]);
  });
});

describe('concurrent duplicates', () => {
  test('two simultaneous registrations of one email give one 201 and one 409', async () => {
    const body = { email: 'race@facultad.example', password: 'clave1234' };
    const statuses = (await Promise.all([post(body), post(body)])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(count()).toBe(1);
  });
});
