const path = require('node:path');
const express = require('express');
const { validateEmail, validatePassword, MSG } = require('./validation');
const { hashPassword } = require('./password');

function createApp(db) {
  const app = express();
  const insert = db.prepare('INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)');

  app.use(express.json({ limit: '10kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.post('/api/registro', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const e = validateEmail(body.email);
    if (e.error) return res.status(400).json({ error: e.error, message: e.message });
    const p = validatePassword(body.password);
    if (p.error) return res.status(400).json({ error: p.error, message: p.message });

    try {
      // Role is fixed here; any "role" field in the body is ignored on purpose.
      const r = insert.run(e.email, hashPassword(body.password), 'estudiante');
      return res.status(201).json({ id: Number(r.lastInsertRowid), email: e.email, role: 'estudiante' });
    } catch (err) {
      if (err && /UNIQUE/i.test(String(err.message))) {
        return res.status(409).json({ error: 'email_duplicate', message: MSG.duplicate });
      }
      throw err;
    }
  });

  // JSON errors (malformed body, oversize, unexpected) fail closed with no account created.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
    res.status(status).json({
      error: status === 500 ? 'server_error' : 'bad_request',
      message: status === 500 ? 'Ocurrió un error. Intentá de nuevo.' : 'La solicitud no es válida.',
    });
  });

  return app;
}

module.exports = { createApp };
