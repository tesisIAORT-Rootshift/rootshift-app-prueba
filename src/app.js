const path = require('node:path');
const express = require('express');

const MSG_EQUIPAMIENTO = 'El equipamiento debe ser "pizarra" o "pantalla".';
const EQUIPAMIENTO = ['pizarra', 'pantalla']; // also the only interpolable column names
const MSG_CAPACIDAD = 'La capacidad mínima debe ser un número entero, 0 o mayor.';

function createApp(db) {
  const app = express();
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/api/salas', (req, res) => {
    const { capacidadMin, equipamiento } = req.query;
    const cap = typeof capacidadMin === 'string' ? capacidadMin : capacidadMin === undefined ? '' : null;
    const eq = typeof equipamiento === 'string' ? equipamiento : equipamiento === undefined ? '' : null;
    if (cap === null || (cap !== '' && !/^\d{1,3}$/.test(cap))) {
      return res.status(400).json({ error: 'capacidad_invalida', field: 'capacidadMin', message: MSG_CAPACIDAD });
    }
    if (eq === null || (eq !== '' && !EQUIPAMIENTO.includes(eq))) {
      return res.status(400).json({ error: 'equipamiento_invalido', field: 'equipamiento', message: MSG_EQUIPAMIENTO });
    }
    let sql = 'SELECT id, nombre, capacidad, pizarra, pantalla FROM salas WHERE activa = 1';
    const params = [];
    if (cap !== '') { sql += ' AND capacidad >= ?'; params.push(Number(cap)); }
    if (eq !== '') sql += ` AND ${eq} = 1`; // eq is whitelisted above
    sql += ' ORDER BY nombre';
    const salas = db.prepare(sql).all(...params).map((s) => ({
      id: s.id, nombre: s.nombre, capacidad: s.capacidad, pizarra: s.pizarra === 1, pantalla: s.pantalla === 1,
    }));
    res.json({ salas });
  });

  return app;
}

module.exports = { createApp };
