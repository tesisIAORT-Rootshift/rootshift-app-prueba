const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SALAS = [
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

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('estudiante', 'administrador')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (email);
    CREATE TABLE IF NOT EXISTS salas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL UNIQUE,
      capacidad INTEGER NOT NULL CHECK (capacidad BETWEEN 2 AND 12),
      pizarra INTEGER NOT NULL DEFAULT 0,
      pantalla INTEGER NOT NULL DEFAULT 0,
      activa INTEGER NOT NULL DEFAULT 1
    );
  `);
  if (db.prepare('SELECT COUNT(*) AS n FROM salas').get().n === 0) {
    const insert = db.prepare('INSERT INTO salas (nombre, capacidad, pizarra, pantalla, activa) VALUES (?, ?, ?, ?, ?)');
    for (const s of SALAS) insert.run(...s);
  }
  return db;
}

module.exports = { openDb };
