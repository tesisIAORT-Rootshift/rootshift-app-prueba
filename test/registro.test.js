import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { validateRegistration } = require('../src/validation');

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

describe('startup data', () => {
  it('seeds 11 salas once', () => {
    expect(db.prepare('SELECT COUNT(*) n FROM salas').get().n).toBe(11);
    expect(db.prepare('SELECT COUNT(*) n FROM salas WHERE activa = 0').get().n).toBe(2);
  });
});
