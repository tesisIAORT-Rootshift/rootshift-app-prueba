const { randomBytes, createHash } = require('node:crypto');

const COOKIE = 'sid';
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const cookieOptions = { httpOnly: true, sameSite: 'lax', path: '/' };

function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

// Server-side sessions: only a hash of the opaque token is stored, so a leaked database cannot be replayed.
function createSessions(db) {
  const insert = db.prepare('INSERT INTO sessions (token_hash, user_id) VALUES (?, ?)');
  const remove = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const lookup = db.prepare(
    'SELECT u.id, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
  );

  return {
    open(res, userId) {
      const token = randomBytes(32).toString('base64url');
      insert.run(hashToken(token), userId);
      res.cookie(COOKIE, token, cookieOptions);
    },
    userFor(req) {
      const token = readCookie(req, COOKIE);
      return token ? lookup.get(hashToken(token)) || null : null;
    },
    close(req, res) {
      const token = readCookie(req, COOKIE);
      if (token) remove.run(hashToken(token));
      res.clearCookie(COOKIE, cookieOptions);
    },
  };
}

module.exports = { createSessions };
