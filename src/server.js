const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('./db');
const { createApp } = require('./app');
const { seedAdmin } = require('./admin');

const dbFile = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'app.sqlite');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
const port = Number(process.env.PORT) || 3000;

async function main() {
  const db = openDb(dbFile);
  // Admin comes from the environment, taken as-is; without both variables there is none.
  await seedAdmin(db, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  createApp(db).listen(port, () => {
    console.log(`Reservas de salas en http://localhost:${port}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
