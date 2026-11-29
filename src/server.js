const express = require('express');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;
// Dominio exacto, sin distinguir mayúsculas; parte local ASCII de 1 a 64 (regex sin flag u: sin plegado Unicode).
const EMAIL_RE = /^[A-Za-z0-9._%+-]{1,64}@facultad\.example$/i;
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;

const MESSAGES = {
  email_domain: 'Solo se aceptan mails @facultad.example.',
  email_duplicate: 'Ese mail ya está registrado.',
  password_short: 'La contraseña debe tener al menos 8 caracteres.',
  password_long: 'La contraseña no puede superar los 128 caracteres.',
  email_required: 'Ingresá tu mail.',
  password_required: 'Ingresá una contraseña.',
  bad_request: 'La solicitud no es válida.',
  rate_limited: 'Demasiados intentos. Esperá un minuto e intentá de nuevo.',
};

const fail = (res, status, error, field) =>
  res.status(status).json({ error, field, message: MESSAGES[error] });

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
  `);
  return db;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function rateLimiter() {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    for (const [ip, h] of hits) if (now - h.start >= RATE_WINDOW_MS) hits.delete(ip);
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const h = hits.get(key) || { start: now, count: 0 };
    h.count += 1;
    hits.set(key, h);
    if (h.count > RATE_LIMIT) return fail(res, 429, 'rate_limited', null);
    next();
  };
}

function createApp(db) {
  const app = express();
  app.disable('x-powered-by');
  const insert = db.prepare('INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)');
  const exists = db.prepare('SELECT 1 FROM users WHERE email = ?');

  app.post('/api/registro', rateLimiter(), express.json({ limit: '10kb' }), (req, res) => {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const { email, password } = body;

    if (typeof email !== 'string' || email === '') return fail(res, 400, 'email_required', 'email');
    if (!EMAIL_RE.test(email)) return fail(res, 400, 'email_domain', 'email');
    if (typeof password !== 'string' || password === '') return fail(res, 400, 'password_required', 'password');
    const length = [...password].length;
    if (length < MIN_PASSWORD) return fail(res, 400, 'password_short', 'password');
    if (length > MAX_PASSWORD) return fail(res, 400, 'password_long', 'password');

    const normalized = email.toLowerCase();
    if (exists.get(normalized)) return fail(res, 409, 'email_duplicate', 'email');
    try {
      const { lastInsertRowid } = insert.run(normalized, hashPassword(password), 'estudiante');
      res.status(201).json({ id: Number(lastInsertRowid), email: normalized, role: 'estudiante' });
    } catch (err) {
      if (/UNIQUE/i.test(String(err.message))) return fail(res, 409, 'email_duplicate', 'email');
      throw err;
    }
  });

  app.use(express.static(path.join(__dirname, '..', 'public')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : null;
    if (status) return fail(res, status, 'bad_request', null);
    console.error(err);
    res.status(500).json({ error: 'internal_error', field: null, message: 'Error interno.' });
  });
  return app;
}

if (require.main === module) {
  const db = openDb(process.env.DB_FILE || 'data/app.sqlite');
  const port = Number(process.env.PORT) || 3000;
  createApp(db).listen(port, () => console.log(`Escuchando en :${port}`));
}

module.exports = { createApp, openDb };
