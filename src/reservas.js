const { fail } = require('./validation');

// Montevideo is UTC-3 all year; every date/time here is built with that offset, never the process zone.
const OFFSET = '-03:00';
const DAY_OPEN = 8 * 60;
const DAY_CLOSE = 22 * 60;
const SLOT = 30;
const MIN_DURATION = 30;
const MAX_DURATION = 120;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ACTIVE = 2;

const MSG = {
  badRequest: 'Elegí una sala, un día y un horario válidos.',
  sala: 'Esa sala no está disponible.',
  horario: 'Solo podés reservar de lunes a sábado, entre las 08:00 y las 22:00 (hora de Montevideo).',
  franja: 'Las reservas tienen que empezar y terminar en punto o y media.',
  duracion: 'La reserva tiene que durar entre 30 minutos y 2 horas.',
  anticipacion:
    'Solo podés reservar desde ahora hasta 7 días hacia adelante; no se puede reservar en el pasado ni una franja que ya empezó.',
  sala_ocupada: 'Esa sala ya tiene una reserva en ese horario.',
  limite_activas: 'Podés tener como máximo 2 reservas activas.',
  superposicion_propia: 'Ya tenés otra reserva que se pisa con ese horario.',
  franja_ocupada: 'Esa franja se acaba de ocupar.',
};
const CONFLICT = new Set(['sala_ocupada', 'limite_activas', 'superposicion_propia', 'franja_ocupada']);
const statusOf = (code) => (CONFLICT.has(code) ? 409 : 400);
const reject = (code) => ({ ok: false, status: statusOf(code), error: code, field: null, message: MSG[code] });

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// A real calendar date (rejects 2026-02-30) as { dow } with 0 = Sunday, independent of the process zone.
function parseFecha(s) {
  const m = typeof s === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null;
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s ? { dow: d.getUTCDay() } : null;
}

const instant = (fecha, mins) => Date.parse(`${fecha}T${hhmm(mins)}:00${OFFSET}`);

function parseBody(body) {
  const b = body && typeof body === 'object' ? body : {};
  const bad = (field) => ({ ok: false, status: 400, error: 'bad_request', field, message: MSG.badRequest });
  if (!Number.isInteger(b.salaId)) return bad('salaId');
  const f = parseFecha(b.fecha);
  if (!f) return bad('fecha');
  for (const k of ['inicio', 'fin']) if (typeof b[k] !== 'string' || !TIME.test(b[k])) return bad(k);
  return { ok: true, value: { salaId: b.salaId, fecha: b.fecha, dow: f.dow, inicio: minutes(b.inicio), fin: minutes(b.fin) } };
}

// RN-1 … RN-4: pure rules over the request and the current instant.
function checkTime({ fecha, dow, inicio, fin }, nowMs) {
  if (dow === 0 || inicio < DAY_OPEN || fin > DAY_CLOSE) return reject('horario');
  if (inicio % SLOT !== 0 || fin % SLOT !== 0) return reject('franja');
  if (fin - inicio < MIN_DURATION || fin - inicio > MAX_DURATION) return reject('duracion');
  const start = instant(fecha, inicio);
  if (start < nowMs || start > nowMs + WEEK_MS) return reject('anticipacion');
  return null;
}

const toReserva = (r) => ({ id: r.id, salaId: r.sala_id, fecha: r.fecha, inicio: hhmm(r.inicio), fin: hhmm(r.fin), estado: 'activa' });

// Checks RN-5 … RN-7 and inserts inside one IMMEDIATE transaction with no await in between;
// the table trigger is the backstop that turns a lost race into franja_ocupada.
function createReserva(db, userId, v, nowMs) {
  const overlapSala = db.prepare(
    "SELECT 1 FROM reservas WHERE sala_id = ? AND fecha = ? AND estado = 'activa' AND inicio < ? AND ? < fin LIMIT 1",
  );
  const mine = db.prepare("SELECT fecha, inicio, fin FROM reservas WHERE user_id = ? AND estado = 'activa'");
  const insert = db.prepare('INSERT INTO reservas (sala_id, user_id, fecha, inicio, fin) VALUES (?, ?, ?, ?, ?)');
  db.exec('BEGIN IMMEDIATE');
  try {
    if (overlapSala.get(v.salaId, v.fecha, v.fin, v.inicio)) return rollback(db, 'sala_ocupada');
    const active = mine.all(userId).filter((r) => instant(r.fecha, r.fin) > nowMs);
    if (active.length >= MAX_ACTIVE) return rollback(db, 'limite_activas');
    if (active.some((r) => r.fecha === v.fecha && r.inicio < v.fin && v.inicio < r.fin)) {
      return rollback(db, 'superposicion_propia');
    }
    const r = insert.run(v.salaId, userId, v.fecha, v.inicio, v.fin);
    db.exec('COMMIT');
    return { ok: true, value: toReserva({ id: Number(r.lastInsertRowid), sala_id: v.salaId, ...v }) };
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    if (/franja_ocupada/.test(String(err.message))) return reject('franja_ocupada');
    throw err;
  }
}

function rollback(db, code) {
  db.exec('ROLLBACK');
  return reject(code);
}

function disponibilidad(db, fecha) {
  const f = parseFecha(fecha);
  if (!f) return fail('bad_request', 'fecha', MSG.badRequest);
  const salas = db.prepare('SELECT id, nombre FROM salas WHERE activa = 1 ORDER BY nombre').all();
  const open = f.dow !== 0;
  const slots = [];
  if (open) for (let m = DAY_OPEN; m < DAY_CLOSE; m += SLOT) slots.push(m);
  const rows = open ? db.prepare("SELECT sala_id, inicio, fin FROM reservas WHERE fecha = ? AND estado = 'activa'").all(fecha) : [];
  return {
    ok: true,
    value: {
      fecha,
      franjas: slots.map(hhmm),
      salas: salas.map((s) => ({
        id: s.id,
        nombre: s.nombre,
        ocupadas: slots.filter((m) => rows.some((r) => r.sala_id === s.id && r.inicio <= m && m < r.fin)).map(hhmm),
      })),
    },
  };
}

module.exports = { MSG, parseBody, checkTime, createReserva, disponibilidad };
