const { openDb } = require('./db');
const { createApp } = require('./app');

const port = Number(process.env.PORT) || 3000;
const db = openDb(process.env.DB_FILE || 'data/app.sqlite');
createApp(db).listen(port, () => console.log(`Reservas de salas escuchando en :${port}`));
