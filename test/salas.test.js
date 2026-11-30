import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { openDb } = require('../src/db');
const { createApp } = require('../src/server');

const MSG_CAP = 'La capacidad mínima debe ser un número entero, 0 o mayor.';
const MSG_EQ = 'El equipamiento debe ser "pizarra" o "pantalla".';

let server;
let base;
beforeAll(async () => {
  const db = openDb(':memory:');
  await new Promise((r) => { server = createApp(db).listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

const get = async (qs) => {
  const res = await fetch(`${base}/api/salas?${qs}`);
  return { status: res.status, body: await res.json() };
};

describe('GET /api/salas validación', () => {
  test.each(['abc', '-1', '1.5', '1000', '1e2'])('capacidadMin=%s -> 400', async (v) => {
    const { status, body } = await get(`capacidadMin=${v}`);
    expect(status).toBe(400);
    expect(body).toEqual({ error: 'capacidad_invalida', field: 'capacidadMin', message: MSG_CAP });
  });

  test.each(['capacidadMin=', 'capacidadMin=0'])('%s -> 200 con las 9 salas', async (qs) => {
    const { status, body } = await get(qs);
    expect(status).toBe(200);
    expect(body.salas).toHaveLength(9);
  });

  test.each(['ninguno', 'ambos', 'Pizarra', 'constructor'])('equipamiento=%s -> 400', async (v) => {
    const { status, body } = await get(`equipamiento=${v}`);
    expect(status).toBe(400);
    expect(body).toEqual({ error: 'equipamiento_invalido', field: 'equipamiento', message: MSG_EQ });
  });

  test('equipamiento= -> 200', async () => {
    const { status, body } = await get('equipamiento=');
    expect(status).toBe(200);
    expect(body.salas).toHaveLength(9);
  });
});
