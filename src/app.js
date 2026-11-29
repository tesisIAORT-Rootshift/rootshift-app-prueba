const crypto = require('node:crypto');
const path = require('node:path');
const { promisify } = require('node:util');
const express = require('express');
const { validateRegistration, REJECTIONS } = require('./validation');

const scrypt = promisify(crypto.scrypt);
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

const reject = (res, code) => {
  const { status, field, message } = REJECTIONS[code];
  return res.status(status).json({ error: code, field, message });
};

function createRateLimiter(limit, windowMs) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip;
    const recent = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      hits.set(ip, recent);
      return res.status(429).json({
        error: 'rate_limited',
        field: null,
        message: 'Demasiados intentos. Esperá un minuto e intentá de nuevo.',
      });
    }
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
    }
    next();
  };
}

function createApp(db) {
  const app = express();
  const insert = db.prepare("INSERT INTO users (email, password_hash, role) VALUES (?, ?, 'estudiante') RETURNING id");
  const exists = db.prepare('SELECT 1 FROM users WHERE email = ?');

  app.post(
    '/api/registro',
    createRateLimiter(RATE_LIMIT, RATE_WINDOW_MS),
    express.json({ limit: '10kb' }),
    async (req, res, next) => {
      try {
        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const invalid = validateRegistration(body);
        if (invalid) return reject(res, invalid);
        const email = body.email.toLowerCase();
        if (exists.get(email)) return reject(res, 'email_duplicate');
        const hash = await hashPassword(body.password);
        try {
          const { id } = insert.get(email, hash);
          return res.status(201).json({ id: Number(id), email, role: 'estudiante' });
        } catch (err) {
          // A concurrent request won the unique index between the check and the insert.
          if (/UNIQUE/i.test(String(err.message))) return reject(res, 'email_duplicate');
          throw err;
        }
      } catch (err) {
        next(err);
      }
    },
  );

  app.use(express.static(path.join(__dirname, '..', 'public')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) {
      console.error(err);
      return res.status(500).json({ error: 'server_error', field: null, message: 'Error interno.' });
    }
    res.status(status).json({ error: 'bad_request', field: null, message: 'La solicitud no es válida.' });
  });

  return app;
}

module.exports = { createApp, hashPassword };
