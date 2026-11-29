import { describe, test, expect } from 'vitest';
import { createApp, openDb } from '../src/server.js';

// Integración sobre la app en memoria: casos que las evals de caja negra no cubren.
const start = async () => {
  const db = openDb(':memory:');
  const server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { db, base, close: () => server.close() };
};
const post = (base, raw) => fetch(`${base}/api/registro`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw });

describe('registro', () => {
  test('hash scrypt, nunca la contraseña', async () => {
    const s = await start();
    await post(s.base, JSON.stringify({ email: 'a@facultad.example', password: 'clave123' }));
    const { password_hash } = s.db.prepare('SELECT password_hash FROM users').get();
    expect(password_hash).toMatch(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
    s.close();
  });
  test('campos requeridos y orden mail → contraseña', async () => {
    const s = await start();
    const j = async (o) => (await post(s.base, JSON.stringify(o))).json();
    expect(await j({})).toMatchObject({ error: 'email_required', field: 'email' });
    expect(await j({ email: 'a@facultad.example' })).toMatchObject({ error: 'password_required' });
    expect(await j({ email: 'a@gmail.com', password: 'x' })).toMatchObject({ error: 'email_domain' });
    s.close();
  });
  test('JSON mal formado → bad_request', async () => {
    const s = await start();
    const res = await post(s.base, '{no');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad_request', field: null, message: 'La solicitud no es válida.' });
    s.close();
  });
  test('más de 20 intentos por minuto → 429', async () => {
    const s = await start();
    let last;
    for (let i = 0; i < 21; i++) last = await post(s.base, '{}');
    expect(last.status).toBe(429);
    expect((await last.json()).error).toBe('rate_limited');
    s.close();
  });
});
