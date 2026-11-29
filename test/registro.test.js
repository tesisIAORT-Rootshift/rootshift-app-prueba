import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { validateRegistration } = require('../src/validation');
const { hashPassword, verifyPassword } = require('../src/passwords');

let server, base, db;
beforeEach(async () => {
  db = openDb(':memory:');
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => { server.close(); db.close(); });

const post = (body, raw) =>
  fetch(`${base}/api/registro`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: raw ?? JSON.stringify(body) });

describe('validateRegistration (unit: pure rules)', () => {
  it.each([
    ['ana@facultad.example', 'password1', null],
    ['ana@sub.facultad.example', 'password1', 'email_domain'],
    ['ana@facultad.example.com', 'password1', 'email_domain'],
    ['josé@facultad.example', 'password1', 'email_domain'],
    ['@facultad.example', 'password1', 'email_domain'],
    [`${'a'.repeat(65)}@facultad.example`, 'password1', 'email_domain'],
    [`${'a'.repeat(64)}@facultad.example`, 'password1', null],
    ['ana@facultad.example\n', 'password1', 'email_domain'],
    ['', 'password1', 'email_required'],
    ['ana@facultad.example', '', 'password_required'],
    ['ana@facultad.example', '1234567', 'password_short'],
    ['ana@facultad.example', 'a'.repeat(128), null],
    ['ana@facultad.example', 'a'.repeat(129), 'password_long'],
    ['bad', 'x', 'email_domain'],
  ])('%s / %s -> %s', (email, password, expected) => {
    expect(validateRegistration({ email, password })).toBe(expected);
  });
});

describe('POST /api/registro', () => {
  it('creates an estudiante, lowercased, ignoring role, hashing with scrypt', async () => {
    const res = await post({ email: 'Ana@Facultad.Example', password: 'password1', role: 'administrador' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 1, email: 'ana@facultad.example', role: 'estudiante' });
    const row = db.prepare('SELECT * FROM users').get();
    expect(row.role).toBe('estudiante');
    expect(row.password_hash).toMatch(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
    expect(row.password_hash).not.toContain('password1');
  });

  it('rejects duplicates case-insensitively with 409', async () => {
    await post({ email: 'ana@facultad.example', password: 'password1' });
    const res = await post({ email: 'Ana@Facultad.Example', password: 'password1' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'email_duplicate', field: 'email', message: 'Ese mail ya está registrado.' });
  });

  it('reports the email error first when both are invalid', async () => {
    const res = await post({ email: 'ana@gmail.com', password: 'x' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'email_domain', field: 'email', message: 'Solo se aceptan mails @facultad.example.' });
  });

  it('rejects malformed JSON with bad_request', async () => {
    const res = await post(null, '{nope');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad_request', field: null, message: 'La solicitud no es válida.' });
  });

  it('rejects oversized bodies with a 4xx bad_request', async () => {
    const res = await post({ email: 'a@facultad.example', password: 'x'.repeat(20000) });
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe('bad_request');
  });

  it('rate-limits at the 21st attempt per minute', async () => {
    for (let i = 0; i < 20; i++) expect((await post({ email: 'x', password: 'y' })).status).toBe(400);
    const res = await post({ email: 'x', password: 'y' });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: 'rate_limited', field: null, message: 'Demasiados intentos. Esperá un minuto e intentá de nuevo.',
    });
  });

  it('serves the registration page with labelled fields', async () => {
    const html = await (await fetch(`${base}/`)).text();
    expect(html).toMatch(/<label for="email"/);
    expect(html).toMatch(/<label for="password"/);
  });
});

describe('POST /api/registro validation over HTTP', () => {
  const EMAIL_DOMAIN = { error: 'email_domain', field: 'email', message: 'Solo se aceptan mails @facultad.example.' };
  it.each([
    ['7-char password', { email: 'ana@facultad.example', password: '1234567' }, 400,
      { error: 'password_short', field: 'password', message: 'La contraseña debe tener al menos 8 caracteres.' }],
    ['129-char password', { email: 'ana@facultad.example', password: 'a'.repeat(129) }, 400,
      { error: 'password_long', field: 'password', message: 'La contraseña no puede superar los 128 caracteres.' }],
    ['empty password', { email: 'ana@facultad.example', password: '' }, 400,
      { error: 'password_required', field: 'password', message: 'Ingresá una contraseña.' }],
    ['empty email', { email: '', password: 'password1' }, 400,
      { error: 'email_required', field: 'email', message: 'Ingresá tu mail.' }],
    ['non-ascii local part', { email: 'josé@facultad.example', password: 'password1' }, 400, EMAIL_DOMAIN],
    ['subdomain', { email: 'ana@sub.facultad.example', password: 'password1' }, 400, EMAIL_DOMAIN],
    ['domain suffix', { email: 'ana@facultad.example.com', password: 'password1' }, 400, EMAIL_DOMAIN],
    ['array body', [], 400, { error: 'email_required', field: 'email', message: 'Ingresá tu mail.' }],
    ['non-string email', { email: 123, password: 'password1' }, 400,
      { error: 'email_required', field: 'email', message: 'Ingresá tu mail.' }],
  ])('%s', async (_n, body, status, expected) => {
    const res = await post(body);
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual(expected);
  });

  it('accepts a 128-char password', async () => {
    const res = await post({ email: 'ana@facultad.example', password: 'a'.repeat(128) });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 1, email: 'ana@facultad.example', role: 'estudiante' });
  });

  it('resolves a concurrent same-mail race to one 201 and one 409', async () => {
    const body = { email: 'race@facultad.example', password: 'password1' };
    const results = await Promise.all([post(body), post(body)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const loser = results.find((r) => r.status === 409);
    expect(await loser.json()).toEqual({ error: 'email_duplicate', field: 'email', message: 'Ese mail ya está registrado.' });
    expect(db.prepare('SELECT COUNT(*) n FROM users').get().n).toBe(1);
  });

  it('lets attempts through again once the rate window expires', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      for (let i = 0; i < 20; i++) await post({ email: 'x', password: 'y' });
      expect((await post({ email: 'x', password: 'y' })).status).toBe(429);
      vi.advanceTimersByTime(60_001);
      expect((await post({ email: 'x', password: 'y' })).status).toBe(400);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('passwords', () => {
  it('verifies the right password and rejects wrong or malformed ones', async () => {
    const stored = await hashPassword('password1');
    expect(await verifyPassword('password1', stored)).toBe(true);
    expect(await verifyPassword('password2', stored)).toBe(false);
    expect(await verifyPassword('password1', 'garbage')).toBe(false);
  });
});

describe('startup data', () => {
  it('seeds 11 salas once', () => {
    expect(db.prepare('SELECT COUNT(*) n FROM salas').get().n).toBe(11);
    expect(db.prepare('SELECT COUNT(*) n FROM salas WHERE activa = 0').get().n).toBe(2);
  });

  it('does not re-seed salas when the same file is opened twice', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'registro-db-'));
    const file = path.join(dir, 'app.db');
    try {
      openDb(file).close();
      const again = openDb(file);
      expect(again.prepare('SELECT COUNT(*) n FROM salas').get().n).toBe(11);
      again.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
