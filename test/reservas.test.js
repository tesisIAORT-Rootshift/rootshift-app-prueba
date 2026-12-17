import { test, beforeAll as before, afterAll as after } from 'vitest';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { parseBody, checkTime, createReserva, disponibilidad } from '../src/reservas.js';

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
