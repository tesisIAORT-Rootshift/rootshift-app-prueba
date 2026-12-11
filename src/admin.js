const { hashPassword } = require('./password');
const { ROLES } = require('./roles');

// Creates the initial administrator from the environment; an existing user is left untouched.
async function seedAdmin(db, rawEmail, password) {
  if (!rawEmail || !password) return;
  const email = rawEmail.toLowerCase();
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return;
  const hash = await hashPassword(password);
  db.prepare('INSERT OR IGNORE INTO users (email, password_hash, role) VALUES (?, ?, ?)').run(email, hash, ROLES.ADMIN);
}

module.exports = { seedAdmin };
