const path = require('node:path');
const express = require('express');
const { validateRegistration } = require('./validation');
const { reject } = require('./rejections');
const { hashPassword } = require('./passwords');

const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;

function createRateLimiter(limit, windowMs) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip;
    const recent = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      hits.set(ip, recent);
      return reject(res, 'rate_limited');
    }
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
    }
    next();
  };
}

// node:sqlite exposes the SQLite extended result code (2067 = SQLITE_CONSTRAINT_UNIQUE).
const isUniqueViolation = (err) => err && (err.errcode === 2067 || err.errcode === 1555);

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
          if (isUniqueViolation(err)) return reject(res, 'email_duplicate');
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
      return reject(res, 'server_error');
    }
    reject(res, 'bad_request', status);
  });

  return app;
}

module.exports = { createApp };
