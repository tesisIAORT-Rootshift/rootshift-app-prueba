const path = require('node:path');
const express = require('express');
const { validateRegistration } = require('./validation');
const { hashPassword } = require('./password');

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 20;
const MAX_TRACKED_IPS = 10_000;
const STUDENT_ROLE = 'estudiante';

const reject = (res, status, error, field, message) => res.status(status).json({ error, field, message });

// Fixed-window counter per IP. Expired entries are dropped when read, and the map is capped
// (oldest entry out) so a flood of distinct IPs cannot grow it without bound.
function rateLimiter() {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    let h = hits.get(req.ip);
    if (!h || now - h.start >= WINDOW_MS) {
      hits.delete(req.ip);
      if (hits.size >= MAX_TRACKED_IPS) hits.delete(hits.keys().next().value);
      h = { start: now, count: 0 };
      hits.set(req.ip, h);
    }
    h.count += 1;
    if (h.count > MAX_ATTEMPTS) {
      return reject(res, 429, 'rate_limited', null, 'Demasiados intentos. Esperá un minuto e intentá de nuevo.');
    }
    next();
  };
}

function createApp(db) {
  const app = express();
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const findByEmail = db.prepare('SELECT id FROM users WHERE email = ?');
  const insertUser = db.prepare('INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)');
  const duplicate = (res) => reject(res, 409, 'email_duplicate', 'email', 'Ese mail ya está registrado.');

  app.post('/api/registro', rateLimiter(), express.json({ limit: '10kb' }), async (req, res, next) => {
    try {
      const v = validateRegistration(req.body ?? {});
      if (!v.ok) return reject(res, v.status, v.error, v.field, v.message);
      if (findByEmail.get(v.email)) return duplicate(res);
      const hash = await hashPassword(v.password);
      try {
        // The role is fixed here: nothing in the request can choose it.
        const { lastInsertRowid } = insertUser.run(v.email, hash, STUDENT_ROLE);
        return res.status(201).json({ id: Number(lastInsertRowid), email: v.email, role: STUDENT_ROLE });
      } catch (err) {
        // A concurrent request may have won the race on the unique index.
        if (/UNIQUE/i.test(err.message)) return duplicate(res);
        throw err;
      }
    } catch (err) {
      next(err);
    }
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status >= 400 && err.status < 500 ? err.status : null;
    if (status) return reject(res, status, 'bad_request', null, 'La solicitud no es válida.');
    console.error(err);
    return reject(res, 500, 'server_error', null, 'Ocurrió un error. Intentá de nuevo.');
  });

  return app;
}

module.exports = { createApp };
