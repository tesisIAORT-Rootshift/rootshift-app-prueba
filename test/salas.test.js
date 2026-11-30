// Integration: /api/salas validation and /salas.html rendering against createApp + an in-memory db.
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
const require = createRequire(import.meta.url);
const { openDb } = require('../src/db.js');
const { createApp } = require('../src/app.js');

const MSG_CAP = 'La capacidad mínima debe ser un número entero, 0 o mayor.';
const MSG_EQ = 'El equipamiento debe ser "pizarra" o "pantalla".';
let db, server, base;

beforeAll(async () => {
  db = openDb(':memory:');
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => { server.close(); db.close(); });

const get = async (qs) => {
  const res = await fetch(`${base}/api/salas${qs}`);
  return { status: res.status, body: await res.json() };
};

describe('capacidadMin validation', () => {
  test.each(['abc', '-1', '1.5', '1000'])('capacidadMin=%s -> 400', async (v) => {
    const r = await get(`?capacidadMin=${v}`);
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: 'capacidad_invalida', field: 'capacidadMin', message: MSG_CAP });
  });

  test('repeated param -> 400', async () => {
    const r = await get('?capacidadMin=5&capacidadMin=6');
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: 'capacidad_invalida', field: 'capacidadMin', message: MSG_CAP });
  });

  test.each(['0', '999'])('capacidadMin=%s -> 200', async (v) => {
    expect((await get(`?capacidadMin=${v}`)).status).toBe(200);
  });

  test('empty capacidadMin means no filter', async () => {
    const r = await get('?capacidadMin=');
    expect(r.status).toBe(200);
    expect(r.body.salas).toHaveLength(9);
  });
});

describe('equipamiento validation', () => {
  test.each(['ninguno', 'ambos', encodeURIComponent('pizarra;--')])('equipamiento=%s -> 400', async (v) => {
    const r = await get(`?equipamiento=${v}`);
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: 'equipamiento_invalido', field: 'equipamiento', message: MSG_EQ });
  });
});

test('/salas.html unfiltered lists the 9 active rooms with exact copy', async () => {
  const dom = await JSDOM.fromURL(`${base}/salas.html`, {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    beforeParse(window) { window.fetch = (url, opts) => fetch(new URL(String(url), base), opts); },
  });
  const { document } = dom.window;
  const deadline = Date.now() + 5000;
  while (document.querySelectorAll('#results li').length === 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 50));
  }
  const items = [...document.querySelectorAll('#results li')];
  expect(items).toHaveLength(9);
  const text = (name) => items.find((li) => li.querySelector('h2').textContent === name).querySelector('p').textContent;
  expect(text('Sala Mercedario')).toBe('Capacidad: 8 personas · Pizarra y pantalla');
  expect(text('Sala Domuyo')).toBe('Capacidad: 5 personas · Sin equipamiento');
  dom.window.close();
});
