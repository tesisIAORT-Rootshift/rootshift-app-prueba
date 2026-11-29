const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('./db');
const { createApp } = require('./app');

const dbFile = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'app.sqlite');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
const port = Number(process.env.PORT) || 3000;

createApp(openDb(dbFile)).listen(port, () => {
  console.log(`Reservas de salas en http://localhost:${port}`);
});
