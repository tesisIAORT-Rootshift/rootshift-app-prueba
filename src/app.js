const path = require('node:path');
const express = require('express');
const { validateEmail, validatePassword, MSG } = require('./validation');
const { hashPassword } = require('./password');
const { rateLimit } = require('./rate-limit');
const { DEFAULT_ROLE } = require('./roles');
const { parseFilters, listActive } = require('./salas');

// SQLITE_CONSTRAINT_UNIQUE, raised by the unique index on users.email.
const SQLITE_CONSTRAINT_UNIQUE = 2067;
const isDuplicateEmail = (err) =>
  err && err.errcode === SQLITE_CONSTRAINT_UNIQUE && /users\.email/.test(String(err.message));

function createApp(db, { rateLimit: limits } = {}) {
  const app = express();
  const insert = db.prepare('INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)');

  app.use('/api/registro', rateLimit(limits));
  app.use(express.json({ limit: '10kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.post('/api/registro', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const e = validateEmail(body.email);
    if (!e.ok) return res.status(400).json({ error: e.error, field: e.field, message: e.message });
    const p = validatePassword(body.password);
    if (!p.ok) return res.status(400).json({ error: p.error, field: p.field, message: p.message });

    const hash = await hashPassword(p.value);
    try {
      // Role is fixed here; any "role" field in the body is ignored on purpose.
      const r = insert.run(e.value, hash, DEFAULT_ROLE);
      return res.status(201).json({ id: Number(r.lastInsertRowid), email: e.value, role: DEFAULT_ROLE });
    } catch (err) {
      if (isDuplicateEmail(err)) {
        return res.status(409).json({ error: 'email_duplicate', field: 'email', message: MSG.duplicate });
      }
      throw err;
    }
  });

  app.get('/api/salas', (req, res) => {
    const f = parseFilters(req.query);
    if (!f.ok) return res.status(400).json({ error: f.error, field: f.field, message: f.message });
    return res.json({ salas: listActive(db, f.value) });
  });

  // JSON errors (malformed body, oversize, unexpected) fail closed with no account created.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
    res.status(status).json({
      error: status === 500 ? 'server_error' : 'bad_request',
      field: null,
      message: status === 500 ? 'Ocurrió un error. Intentá de nuevo.' : 'La solicitud no es válida.',
    });
  });

  return app;
}

module.exports = { createApp };
