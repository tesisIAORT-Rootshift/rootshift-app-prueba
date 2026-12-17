const { DatabaseSync } = require('node:sqlite');
const { ROLES } = require('./roles');
const { MIN_CAPACITY, MAX_CAPACITY } = require('./salas');

const roleList = Object.values(ROLES).map((r) => `'${r}'`).join(', ');

// Initial catalogue: varied capacities and equipment, plus deactivated rooms.
const SEED_SALAS = [
  // nombre, capacidad, pizarra, pantalla, activa
  ['Sala Aconcagua', 4, 1, 0, 1],
  ['Sala Bermejo', 4, 0, 1, 1],
  ['Sala Cerro Torre', 5, 1, 1, 1],
  ['Sala Domuyo', 5, 0, 0, 1],
  ['Sala Fitz Roy', 6, 1, 0, 1],
  ['Sala Llullaillaco', 6, 0, 1, 1],
  ['Sala Mercedario', 8, 1, 1, 1],
  ['Sala Ojos del Salado', 10, 0, 0, 1],
  ['Sala Tronador', 12, 0, 1, 1],
  ['Sala Vinicunca', 8, 1, 1, 0],
  ['Sala Yerupajá', 12, 1, 0, 0],
];

function seedSalas(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM salas').get().n > 0) return;
  const insert = db.prepare('INSERT INTO salas (nombre, capacidad, pizarra, pantalla, activa) VALUES (?, ?, ?, ?, ?)');
  for (const row of SEED_SALAS) insert.run(...row);
}

function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN (${roleList})),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (email);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users (id),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS salas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL UNIQUE,
      capacidad INTEGER NOT NULL CHECK (capacidad BETWEEN ${MIN_CAPACITY} AND ${MAX_CAPACITY}),
      pizarra INTEGER NOT NULL DEFAULT 0 CHECK (pizarra IN (0, 1)),
      pantalla INTEGER NOT NULL DEFAULT 0 CHECK (pantalla IN (0, 1)),
      activa INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0, 1))
    );
    CREATE TABLE IF NOT EXISTS reservas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sala_id INTEGER NOT NULL REFERENCES salas (id),
      user_id INTEGER NOT NULL REFERENCES users (id),
      fecha TEXT NOT NULL,
      inicio INTEGER NOT NULL,
      fin INTEGER NOT NULL CHECK (fin > inicio),
      estado TEXT NOT NULL DEFAULT 'activa'
    );
    CREATE INDEX IF NOT EXISTS reservas_sala_fecha ON reservas (sala_id, fecha);
    CREATE INDEX IF NOT EXISTS reservas_user ON reservas (user_id);
    -- Same overlap condition as overlapSala in src/reservas.js; keep the two in step.
    CREATE TRIGGER IF NOT EXISTS reservas_sin_superposicion BEFORE INSERT ON reservas
    WHEN EXISTS (
      SELECT 1 FROM reservas r
      WHERE r.sala_id = NEW.sala_id AND r.fecha = NEW.fecha AND r.estado = 'activa'
        AND r.inicio < NEW.fin AND NEW.inicio < r.fin
    )
    BEGIN
      SELECT RAISE(ABORT, 'franja_ocupada');
    END;
  `);
  seedSalas(db);
  return db;
}

module.exports = { openDb };
