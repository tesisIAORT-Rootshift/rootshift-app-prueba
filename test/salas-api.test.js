import { describe, test, expect } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { openDb } = require('../src/db.js');
const { createApp } = require('../src/app.js');

// Integration over real HTTP against an in-memory database.
async function withApp(fn) {
  const server = createApp(openDb(':memory:')).listen(0);
  try { return await fn(`http://127.0.0.1:${server.address().port}`); } finally { server.close(); }
}
const get = (qs) => withApp(async (b) => { const r = await fetch(`${b}/api/salas${qs}`); return { status: r.status, body: await r.json() }; });

describe('GET /api/salas', () => {
  test('rejects malformed capacidadMin', async () => {
    for (const v of ['-1', 'abc', '1.5', '1000', '%201']) {
      const r = await get(`?capacidadMin=${v}`);
      expect(r.status, v).toBe(400);
      expect(r.body).toEqual({ error: 'capacidad_invalida', field: 'capacidadMin', message: 'La capacidad mínima debe ser un número entero, 0 o mayor.' });
    }
    expect((await get('?capacidadMin=1&capacidadMin=2')).status).toBe(400);
  });
  test('empty parameters mean no filter; boundary 0 and 999 are valid', async () => {
    expect((await get('?capacidadMin=&equipamiento=')).body.salas).toHaveLength(9);
    expect((await get('?capacidadMin=0')).body.salas).toHaveLength(9);
    expect((await get('?capacidadMin=999')).body.salas).toEqual([]);
  });
  test('capacidadMin=6 is inclusive and combined with equipment is AND', async () => {
    expect((await get('?capacidadMin=6')).body.salas.map((s) => s.capacidad).sort((a, b) => a - b)).toEqual([6, 6, 8, 10, 12]);
    expect((await get('?capacidadMin=6&equipamiento=pantalla')).body.salas.map((s) => s.nombre)).toEqual(['Sala Llullaillaco', 'Sala Mercedario', 'Sala Tronador']);
  });
  test('invalid equipamiento returns exact error', async () => {
    const r = await get('?equipamiento=ambos');
    expect(r.status).toBe(400);
    expect((await get('?equipamiento=pizarra&equipamiento=pantalla')).status).toBe(400);
    expect((await get('?equipamiento=pizarra&equipamiento=pantalla')).body.error).toBe('equipamiento_invalido');
    expect(r.body).toEqual({ error: 'equipamiento_invalido', field: 'equipamiento', message: 'El equipamiento debe ser "pizarra" o "pantalla".' });
  });
});
