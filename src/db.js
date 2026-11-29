const { DatabaseSync } = require('node:sqlite');
const { ROLES } = require('./roles');

const roleList = Object.values(ROLES).map((r) => `'${r}'`).join(', ');

function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN (${roleList})),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (email);
  `);
  return db;
}

module.exports = { openDb };
