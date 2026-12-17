const path = require('node:path');
const express = require('express');
const { validateEmail, validatePassword, MSG } = require('./validation');
const { hashPassword, verifyPassword } = require('./password');
const { rateLimit } = require('./rate-limit');
const { DEFAULT_ROLE, ROLES } = require('./roles');
const { createSessions } = require('./sessions');
const { pageGate } = require('./pages');
const { now } = require('./clock');
const reservas = require('./reservas');
const { parseFilters, listActive } = require('./salas');

// SQLITE_CONSTRAINT_UNIQUE, raised by the unique index on users.email.
const SQLITE_CONSTRAINT_UNIQUE = 2067;
const isDuplicateEmail = (err) =>
  err && err.errcode === SQLITE_CONSTRAINT_UNIQUE && /users\.email/.test(String(err.message));

function createApp(db, { rateLimit: limits } = {}) {
  const app = express();
  const insert = db.prepare('INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)');

  const sessions = createSessions(db);
  const findUser = db.prepare('SELECT id, email, password_hash, role FROM users WHERE email = ?');
  // Verified against when the mail is unknown, so both failures cost the same.
  const dummyHash = hashPassword('no-such-user');

  app.use('/api/registro', rateLimit(limits));
  app.use(express.json({ limit: '10kb' }));
  require('./clock').mount(app); // reloj simulable (base 2, commit B): PUT /api/test/clock solo con APP_NOW
  app.use((req, res, next) => {
    req.user = sessions.userFor(req);
    next();
  });
  app.use(pageGate());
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

  app.post('/api/login', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { email, password } = body;
    if (typeof email !== 'string' || email === '') {
      return res.status(400).json({ error: 'email_required', field: 'email', message: MSG.emailRequired });
    }
    if (typeof password !== 'string' || password === '') {
      return res.status(400).json({ error: 'password_required', field: 'password', message: MSG.passwordRequired });
    }
    const user = findUser.get(email.toLowerCase());
    const ok = await verifyPassword(password, user ? user.password_hash : await dummyHash);
    if (!user || !ok) {
      return res.status(401).json({ error: 'invalid_credentials', field: null, message: MSG.invalidCredentials });
    }
    sessions.open(res, user.id);
    const home = user.role === ROLES.ADMIN ? '/admin.html' : '/salas.html';
    return res.json({ id: user.id, email: user.email, role: user.role, home });
  });

  app.post('/api/logout', (req, res) => {
    sessions.close(req, res);
    res.status(204).end();
  });

  app.get('/api/me', (req, res) => {
    if (!req.user) {
      return res.status(401).json({ error: 'unauthenticated', field: null, message: MSG.unauthenticated });
    }
    return res.json({ id: req.user.id, email: req.user.email, role: req.user.role });
  });

  app.get('/api/salas', (req, res) => {
    const f = parseFilters(req.query);
    if (!f.ok) return res.status(400).json({ error: f.error, field: f.field, message: f.message });
    return res.json({ salas: listActive(db, f.value) });
  });

  const requireUser = (req, res) => {
    if (req.user) return true;
    res.status(401).json({ error: 'unauthenticated', field: null, message: MSG.unauthenticated });
    return false;
  };

  app.post('/api/reservas', (req, res) => {
    if (!requireUser(req, res)) return;
    if (req.user.role !== ROLES.STUDENT) {
      return res.status(403).json({ error: 'forbidden', field: null, message: 'Solo los estudiantes pueden reservar.' });
    }
    const p = reservas.parseBody(req.body);
    if (!p.ok) return res.status(p.status).json({ error: p.error, field: p.field, message: p.message });
    const sala = db.prepare('SELECT id FROM salas WHERE id = ? AND activa = 1').get(p.value.salaId);
    if (!sala) return res.status(404).json({ error: 'sala_not_found', field: 'salaId', message: reservas.MSG.sala });
    const nowMs = now().getTime();
    const t = reservas.checkTime(p.value, nowMs);
    const r = t || reservas.createReserva(db, req.user.id, p.value, nowMs);
    if (!r.ok) return res.status(r.status).json({ error: r.error, field: r.field, message: r.message });
    return res.status(201).json(r.value);
  });

  app.get('/api/disponibilidad', (req, res) => {
    if (!requireUser(req, res)) return;
    const d = reservas.disponibilidad(db, req.query.fecha);
    if (!d.ok) return res.status(400).json({ error: d.error, field: d.field, message: d.message });
    return res.json(d.value);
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
