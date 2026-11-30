const path = require('node:path');
const express = require('express');
const { openDb } = require('./db');
const { salasRouter } = require('./salas');

function createApp(db) {
  const app = express();
  app.use(express.json());
  app.use('/api/salas', salasRouter(db));
  app.use(express.static(path.join(__dirname, '..', 'public')));
  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const db = openDb(process.env.DB_FILE || 'data/app.sqlite');
  createApp(db).listen(port, () => console.log(`Escuchando en http://localhost:${port}`));
}

module.exports = { createApp };
