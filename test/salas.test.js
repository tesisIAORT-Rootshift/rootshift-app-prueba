const { test, before, after } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { listActive } = require('../src/salas');

let server, base, db;

before(async () => {
  db = openDb(':memory:');
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const get = async (qs = '') => {
  const res = await fetch(`${base}/api/salas${qs}`);
  return { status: res.status, body: await res.json() };
};
const names = (b) => b.salas.map((s) => s.nombre);

test('listar sin filtros devuelve solo las activas', async () => {
  const inactive = db.prepare('SELECT nombre FROM salas WHERE activa = 0').all().map((r) => r.nombre);
  assert.ok(inactive.length >= 1, 'seed must include a deactivated room');
  const active = db.prepare('SELECT COUNT(*) AS n FROM salas WHERE activa = 1').get().n;
  const { status, body } = await get();
  assert.equal(status, 200);
  assert.equal(body.salas.length, active);
  for (const n of inactive) assert.ok(!names(body).includes(n));
});

test('capacidad mínima 6 incluye el borde 6 y excluye menores', async () => {
  const { body } = await get('?capacidadMin=6');
  const caps = body.salas.map((s) => s.capacidad);
  assert.ok(caps.includes(6));
  assert.ok(caps.every((c) => c >= 6));
  const expected = db.prepare('SELECT COUNT(*) AS n FROM salas WHERE activa = 1 AND capacidad >= 6').get().n;
  assert.equal(body.salas.length, expected);
});

test('capacidad mínima 7 excluye las de capacidad 6', async () => {
  const { body } = await get('?capacidadMin=7');
  assert.ok(body.salas.length > 0);
  assert.ok(body.salas.every((s) => s.capacidad >= 7));
});

test('pizarra muestra pizarra y ambos, no solo pantalla ni ninguno', async () => {
  const { body } = await get('?equipamiento=pizarra');
  assert.ok(body.salas.length > 0);
  assert.ok(body.salas.every((s) => s.pizarra));
  assert.ok(body.salas.some((s) => s.pizarra && s.pantalla), 'includes rooms with both');
  const expected = db.prepare('SELECT COUNT(*) AS n FROM salas WHERE activa = 1 AND pizarra = 1').get().n;
  assert.equal(body.salas.length, expected);
});

test('pantalla muestra pantalla y ambos', async () => {
  const { body } = await get('?equipamiento=pantalla');
  assert.ok(body.salas.every((s) => s.pantalla));
  assert.ok(body.salas.some((s) => s.pizarra && s.pantalla));
  assert.ok(body.salas.some((s) => !s.pizarra), 'includes screen-only rooms');
});

test('filtros combinados se aplican con AND', async () => {
  const { body } = await get('?capacidadMin=6&equipamiento=pantalla');
  assert.ok(body.salas.length > 0);
  assert.ok(body.salas.every((s) => s.capacidad >= 6 && s.pantalla));
  const expected = db
    .prepare('SELECT COUNT(*) AS n FROM salas WHERE activa = 1 AND capacidad >= 6 AND pantalla = 1')
    .get().n;
  assert.equal(body.salas.length, expected);
  // Strictly narrower than either filter alone.
  assert.ok(body.salas.length < (await get('?capacidadMin=6')).body.salas.length);
  assert.ok(body.salas.length < (await get('?equipamiento=pantalla')).body.salas.length);
});

test('sin coincidencias devuelve lista vacía', async () => {
  // The only active capacity-12 room has a screen but no whiteboard.
  const { status, body } = await get('?capacidadMin=12&equipamiento=pizarra');
  assert.equal(status, 200);
  assert.deepEqual(body.salas, []);
});

test('una sala desactivada no aparece aunque cumpla los filtros', async () => {
  const { body } = await get('?capacidadMin=12&equipamiento=pizarra');
  assert.ok(!names(body).includes('Sala Yerupajá'));
});

for (const qs of ['?equipamiento=ninguno', '?equipamiento=PIZARRA', '?equipamiento=pizarra&equipamiento=pantalla', '?equipamiento=1%3D1', '?equipamiento=constructor']) {
  test(`equipamiento inválido ${qs} responde 400`, async () => {
    const { status, body } = await get(qs);
    assert.equal(status, 400);
    assert.equal(body.field, 'equipamiento');
  });
}

for (const qs of ['?capacidadMin=abc', '?capacidadMin=1.5', '?capacidadMin=-1', '?capacidadMin=1&capacidadMin=2', '?capacidadMin=1234']) {
  test(`capacidadMin inválida ${qs} responde 400`, async () => {
    const { status, body } = await get(qs);
    assert.equal(status, 400);
    assert.equal(body.field, 'capacidadMin');
  });
}

test('capacidad mínima 13 que ninguna sala cumple responde 200 vacío', async () => {
  const { status, body } = await get('?capacidadMin=13');
  assert.equal(status, 200);
  assert.deepEqual(body.salas, []);
});

for (const qs of ['?capacidadMin=0', '?capacidadMin=1']) {
  test(`capacidad mínima ${qs} equivale a sin filtro`, async () => {
    const all = await get();
    const { status, body } = await get(qs);
    assert.equal(status, 200);
    assert.equal(body.salas.length, all.body.salas.length);
  });
}

test('parámetros vacíos equivalen a sin filtro', async () => {
  const all = await get();
  const { body } = await get('?capacidadMin=&equipamiento=');
  assert.equal(body.salas.length, all.body.salas.length);
});

test('el seed es idempotente al reabrir la base', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'salas-'));
  const file = path.join(dir, 'a.sqlite');
  const count = (d) => d.prepare('SELECT COUNT(*) AS n FROM salas').get().n;
  const first = openDb(file);
  const n = count(first);
  first.close();
  const again = openDb(file);
  assert.equal(count(again), n);
  again.close();
  fs.rmSync(dir, { recursive: true });
});

test('listActive rechaza un equipamiento heredado del prototipo', () => {
  assert.throws(() => listActive(db, { capacidadMin: null, equipamiento: 'constructor' }), /unknown equipment filter/);
});
