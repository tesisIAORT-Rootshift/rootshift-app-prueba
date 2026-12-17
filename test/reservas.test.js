import { test, vi, beforeAll as before, afterAll as after } from 'vitest';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/password.js';
import { createApp } from '../src/app.js';
import { parseBody, checkTime, createReserva, disponibilidad } from '../src/reservas.js';

// The app's clock reads APP_NOW at load, so it must be set before the imports above run.
vi.hoisted(() => { process.env.APP_NOW = '2026-12-14T09:00:00-03:00'; });

// Monday 2026-12-14 09:00 Montevideo; the rules take "now" as a parameter so no real clock is involved.
const NOW = Date.parse('2026-12-14T09:00:00-03:00');
const check = (fecha, inicio, fin, nowMs = NOW) => {
  const p = parseBody({ salaId: 1, fecha, inicio, fin });
  assert.ok(p.ok, JSON.stringify(p));
  return checkTime(p.value, nowMs);
};
const code = (r) => (r ? r.error : null);

test('RN-1 horario: sábado 08:00 pasa; domingo y fuera de 08–22 no', () => {
  assert.equal(code(check('2026-12-19', '08:00', '08:30')), null);
  assert.equal(code(check('2026-12-20', '10:00', '11:00')), 'horario');
  assert.equal(code(check('2026-12-14', '07:30', '08:00')), 'horario');
  assert.equal(code(check('2026-12-14', '21:30', '22:30')), 'horario');
  assert.equal(code(check('2026-12-14', '21:30', '22:00')), null);
});

test('RN-2 y RN-3: minutos :00/:30 y duración 30–120', () => {
  assert.equal(code(check('2026-12-15', '09:15', '10:00')), 'franja');
  assert.equal(code(check('2026-12-15', '09:00', '10:10')), 'franja');
  assert.equal(code(check('2026-12-15', '09:00', '09:30')), null);
  assert.equal(code(check('2026-12-15', '09:00', '11:00')), null);
  assert.equal(code(check('2026-12-15', '09:00', '09:00')), 'duracion');
  assert.equal(code(check('2026-12-15', '10:00', '09:00')), 'duracion');
  assert.equal(code(check('2026-12-15', '09:00', '11:30')), 'duracion');
});

test('RN-4 anticipación: bordes inclusivos con reloj simulado, y la franja siguiente rechazada', () => {
  assert.equal(code(check('2026-12-14', '09:00', '09:30')), null);
  assert.equal(code(check('2026-12-14', '08:30', '09:00')), 'anticipacion');
  assert.equal(code(check('2026-12-21', '09:00', '09:30')), null);
  assert.equal(code(check('2026-12-21', '09:30', '10:00')), 'anticipacion');
  assert.equal(code(check('2026-12-22', '10:00', '11:00')), 'anticipacion');
  const t1015 = Date.parse('2026-12-14T10:15:00-03:00');
  assert.equal(code(check('2026-12-14', '10:00', '11:00', t1015)), 'anticipacion');
  assert.equal(code(check('2026-12-14', '10:30', '11:00', t1015)), null);
});

test('RN-4 uses Montevideo even when the next UTC day has started', () => {
  // Monday 21:30 Montevideo is already Tuesday in UTC.
  assert.equal(code(check('2026-12-14', '21:30', '22:00')), null);
  const sat2045 = Date.parse('2026-12-19T20:45:00-03:00');
  assert.equal(code(check('2026-12-19', '21:00', '22:00', sat2045)), null);
});

test('formato inválido señala el campo', () => {
  const f = (b) => parseBody({ salaId: 1, fecha: '2026-12-15', inicio: '10:00', fin: '11:00', ...b });
  assert.equal(f({ fecha: '2026-02-30' }).field, 'fecha');
  assert.equal(f({ salaId: '1' }).field, 'salaId');
  assert.equal(f({ inicio: '24:00' }).field, 'inicio');
  assert.equal(f({ fin: '9:00' }).field, 'fin');
  assert.equal(f({ inicio: 1000 }).field, 'inicio');
  assert.ok(f({}).ok);
});

let db;
before(() => { db = openDb(':memory:'); });
let n = 0;
const user = () => {
  n += 1;
  return Number(db.prepare("INSERT INTO users (email, password_hash, role) VALUES (?, 'x', 'estudiante')").run(`t${n}@facultad.example`).lastInsertRowid);
};
const put = (uid, salaId, fecha, inicio, fin, nowMs = NOW) => {
  const p = parseBody({ salaId, fecha, inicio, fin });
  return createReserva(db, uid, p.value, nowMs);
};

test('RN-5: pisarse se rechaza, contiguas se aceptan', () => {
  const [s] = db.prepare('SELECT id FROM salas WHERE activa = 1').all();
  const a = user(), b = user(), c = user();
  assert.ok(put(a, s.id, '2026-12-15', '10:00', '11:00').ok);
  assert.equal(put(b, s.id, '2026-12-15', '10:30', '11:30').error, 'sala_ocupada');
  assert.ok(put(b, s.id, '2026-12-15', '11:00', '12:00').ok);
  assert.ok(put(c, s.id, '2026-12-15', '09:00', '10:00').ok);
});

test('RN-6 y RN-7: tope de 2 activas y sin pisar la propia en otra sala', () => {
  const [s1, s2, s3] = db.prepare('SELECT id FROM salas WHERE activa = 1 ORDER BY id').all();
  const u = user();
  assert.ok(put(u, s1.id, '2026-12-16', '10:00', '11:00').ok);
  assert.equal(put(u, s2.id, '2026-12-16', '10:30', '11:30').error, 'superposicion_propia');
  assert.ok(put(u, s2.id, '2026-12-16', '11:00', '12:00').ok);
  assert.equal(put(u, s3.id, '2026-12-16', '15:00', '16:00').error, 'limite_activas');
  // Once the first one ended (per the injected clock) it no longer counts.
  const later = Date.parse('2026-12-16T11:30:00-03:00');
  assert.ok(put(u, s3.id, '2026-12-16', '15:00', '16:00', later).ok);
});

test('RN-8: the table itself refuses an overlapping insert that skipped the checks', () => {
  const [s] = db.prepare('SELECT id FROM salas WHERE activa = 1 ORDER BY id DESC').all();
  const u = user();
  const ins = db.prepare('INSERT INTO reservas (sala_id, user_id, fecha, inicio, fin) VALUES (?, ?, ?, ?, ?)');
  ins.run(s.id, u, '2026-12-17', 600, 660);
  assert.throws(() => ins.run(s.id, u, '2026-12-17', 630, 690), /franja_ocupada/);
});

test('disponibilidad: 28 franjas, ocupadas de la reserva, domingo vacío', () => {
  const d = disponibilidad(db, '2026-12-15');
  assert.equal(d.value.franjas.length, 28);
  assert.equal(d.value.franjas[27], '21:30');
  const s = db.prepare('SELECT id FROM salas WHERE activa = 1 ORDER BY id').get();
  assert.deepEqual(d.value.salas.find((x) => x.id === s.id).ocupadas, ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30']);
  const dom = disponibilidad(db, '2026-12-20');
  assert.deepEqual(dom.value.franjas, []);
  assert.ok(dom.value.salas.every((x) => x.ocupadas.length === 0));
  assert.equal(disponibilidad(db, 'nope').ok, false);
});

// HTTP-level access rules.
let server, base;
before(async () => {
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('API: sin sesión 401 y /reservar.html redirige al login', async () => {
  const r = await fetch(`${base}/api/reservas`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 401);
  assert.equal((await fetch(`${base}/api/disponibilidad?fecha=2026-12-15`)).status, 401);
  const p = await fetch(`${base}/reservar.html`, { redirect: 'manual' });
  assert.equal(p.status, 302);
  assert.equal(p.headers.get('location'), '/login.html');
});

// createReserva's catch branch: the trigger fires inside the transaction (the pre-check is blinded).
const blindOverlap = (real) => new Proxy(real, {
  get(t, k) {
    if (k === 'prepare') {
      return (sql) => (sql.includes('FROM reservas WHERE sala_id') ? { get: () => undefined } : t.prepare(sql));
    }
    const v = t[k];
    return typeof v === 'function' ? v.bind(t) : v;
  },
});

test('RN-8: a lost race rolls back and answers franja_ocupada, leaving no open transaction', () => {
  const s = db.prepare('SELECT id FROM salas WHERE activa = 1 ORDER BY id').get();
  const [a, b] = [user(), user()];
  assert.ok(put(a, s.id, '2026-12-18', '10:00', '11:00').ok);
  const before = db.prepare('SELECT COUNT(*) AS n FROM reservas').get().n;
  const p = parseBody({ salaId: s.id, fecha: '2026-12-18', inicio: '10:30', fin: '11:30' });
  const r = createReserva(blindOverlap(db), b, p.value, NOW);
  assert.equal(r.ok, false);
  assert.equal(r.status, 409);
  assert.equal(r.error, 'franja_ocupada');
  assert.equal(r.message, 'Esa franja se acaba de ocupar.');
  assert.equal(db.isTransaction, false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reservas').get().n, before);
  assert.ok(put(b, s.id, '2026-12-18', '12:00', '13:00').ok, 'the connection is usable afterwards');
});

test('createReserva rethrows unexpected errors after rolling back', () => {
  const s = db.prepare('SELECT id FROM salas WHERE activa = 1 ORDER BY id').get();
  const broken = new Proxy(db, {
    get(t, k) {
      if (k === 'prepare') {
        return (sql) => (sql.startsWith('INSERT') ? { run: () => { throw new Error('boom'); } } : t.prepare(sql));
      }
      const v = t[k];
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
  const p = parseBody({ salaId: s.id, fecha: '2026-12-18', inicio: '15:00', fin: '16:00' });
  assert.throws(() => createReserva(broken, user(), p.value, NOW), /boom/);
  assert.equal(db.isTransaction, false);
});

// POST /api/reservas end to end, on its own database and the simulated clock (Monday 09:00 Montevideo).
let db2, server2, base2, salaA, salaB, inactiva;
before(async () => {
  db2 = openDb(':memory:');
  [salaA, salaB] = db2.prepare('SELECT id FROM salas WHERE activa = 1 ORDER BY id').all().map((r) => r.id);
  inactiva = db2.prepare('SELECT id FROM salas WHERE activa = 0').get().id;
  server2 = createApp(db2).listen(0);
  await new Promise((r) => server2.once('listening', r));
  base2 = `http://127.0.0.1:${server2.address().port}`;
});
after(() => server2.close());

const json = (cookie, body, method = 'POST') => ({
  method,
  headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
  body: JSON.stringify(body),
});
const setClock = (iso) => fetch(`${base2}/api/test/clock`, json(null, { now: iso }, 'PUT'));
let m = 0;
async function login(role = 'estudiante') {
  m += 1;
  const email = `http${m}@facultad.example`;
  const password = ['Clave', 'segura', '123'].join('-');
  if (role === 'admin') {
    db2.prepare("INSERT INTO users (email, password_hash, role) VALUES (?, ?, 'administrador')").run(email, await hashPassword(password));
  } else {
    const reg = await fetch(`${base2}/api/registro`, json(null, { email, password }));
    assert.equal(reg.status, 201);
  }
  const res = await fetch(`${base2}/api/login`, json(null, { email, password }));
  assert.equal(res.status, 200);
  return res.headers.getSetCookie()[0].split(';')[0];
}
const reservar = async (cookie, body) => {
  const res = await fetch(`${base2}/api/reservas`, json(cookie, body));
  return { status: res.status, body: await res.json() };
};
const dispo = async (cookie, fecha) => (await fetch(`${base2}/api/disponibilidad?fecha=${fecha}`, { headers: { Cookie: cookie } })).json();

test('HTTP: a student books, gets the exact 201 shape and the slot shows up busy for others', async () => {
  await setClock('2026-12-14T09:00:00-03:00');
  const [a, b] = [await login(), await login()];
  const r = await reservar(a, { salaId: salaA, fecha: '2026-12-15', inicio: '10:00', fin: '11:00' });
  assert.equal(r.status, 201);
  assert.deepEqual(r.body, { id: r.body.id, salaId: salaA, fecha: '2026-12-15', inicio: '10:00', fin: '11:00', estado: 'activa' });
  assert.equal(typeof r.body.id, 'number');
  const d = await dispo(b, '2026-12-15');
  assert.deepEqual(d.salas.find((s) => s.id === salaA).ocupadas, ['10:00', '10:30']);
  assert.deepEqual(d.salas.find((s) => s.id === salaB).ocupadas, []);
});

test('HTTP: an administrator cannot book (403, exact message) and nothing is stored', async () => {
  const admin = await login('admin');
  const before = db2.prepare('SELECT COUNT(*) AS n FROM reservas').get().n;
  const r = await reservar(admin, { salaId: salaA, fecha: '2026-12-16', inicio: '10:00', fin: '11:00' });
  assert.equal(r.status, 403);
  assert.deepEqual(r.body, { error: 'forbidden', field: null, message: 'Solo los estudiantes pueden reservar.' });
  assert.equal(db2.prepare('SELECT COUNT(*) AS n FROM reservas').get().n, before);
});

test('HTTP: unknown or deactivated sala is 404; bad format is 400 with the field', async () => {
  const u = await login();
  const ok = { fecha: '2026-12-16', inicio: '10:00', fin: '11:00' };
  for (const salaId of [inactiva, 99999]) {
    const r = await reservar(u, { salaId, ...ok });
    assert.equal(r.status, 404);
    assert.deepEqual(r.body, { error: 'sala_not_found', field: 'salaId', message: 'Esa sala no está disponible.' });
  }
  const bad = 'Elegí una sala, un día y un horario válidos.';
  for (const [patch, field] of [[{ fecha: '2026-02-30' }, 'fecha'], [{ inicio: '10:60' }, 'inicio'], [{ salaId: undefined }, 'salaId']]) {
    const r = await reservar(u, { salaId: salaA, ...ok, ...patch });
    assert.equal(r.status, 400);
    assert.deepEqual(r.body, { error: 'bad_request', field, message: bad });
  }
});

test('HTTP: every rule answers its status and exact message', async () => {
  await setClock('2026-12-14T09:00:00-03:00');
  const u = await login(), other = await login();
  const slot = (fecha, inicio, fin, salaId = salaA) => ({ salaId, fecha, inicio, fin });
  const expect = async (cookie, body, status, error, message) => {
    const r = await reservar(cookie, body);
    assert.equal(r.status, status, JSON.stringify(r.body));
    assert.deepEqual(r.body, { error, field: null, message });
  };
  await expect(u, slot('2026-12-20', '10:00', '11:00'), 400, 'horario', 'Solo podés reservar de lunes a sábado, entre las 08:00 y las 22:00 (hora de Montevideo).');
  await expect(u, slot('2026-12-15', '09:15', '10:00'), 400, 'franja', 'Las reservas tienen que empezar y terminar en punto o y media.');
  await expect(u, slot('2026-12-15', '09:00', '11:30'), 400, 'duracion', 'La reserva tiene que durar entre 30 minutos y 2 horas.');
  await expect(u, slot('2026-12-22', '10:00', '11:00'), 400, 'anticipacion', 'Solo podés reservar desde ahora hasta 7 días hacia adelante; no se puede reservar en el pasado ni una franja que ya empezó.');
  assert.equal((await reservar(other, slot('2026-12-17', '10:00', '11:00'))).status, 201);
  await expect(u, slot('2026-12-17', '10:30', '11:30'), 409, 'sala_ocupada', 'Esa sala ya tiene una reserva en ese horario.');
  assert.equal((await reservar(u, slot('2026-12-17', '12:00', '13:00'))).status, 201);
  await expect(u, slot('2026-12-17', '12:30', '13:30', salaB), 409, 'superposicion_propia', 'Ya tenés otra reserva que se pisa con ese horario.');
  assert.equal((await reservar(u, slot('2026-12-17', '14:00', '15:00'))).status, 201);
  await expect(u, slot('2026-12-17', '16:00', '17:00'), 409, 'limite_activas', 'Podés tener como máximo 2 reservas activas.');
});

test('HTTP: the rules use the simulated clock (moving it changes RN-4 and the active count)', async () => {
  const u = await login();
  const body = { salaId: salaB, fecha: '2026-12-22', inicio: '10:00', fin: '11:00' };
  await setClock('2026-12-14T09:00:00-03:00');
  assert.equal((await reservar(u, body)).status, 400);
  await setClock('2026-12-15T10:00:00-03:00');
  assert.equal((await reservar(u, body)).status, 201);
  await setClock('2026-12-22T10:15:00-03:00');
  assert.equal((await reservar(u, { ...body, inicio: '10:00', fin: '10:30' })).body.error, 'anticipacion');
});
