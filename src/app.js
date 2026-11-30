const express = require('express');
const path = require('node:path');

const MSG_CAPACIDAD = 'La capacidad mínima debe ser un número entero, 0 o mayor.';
const MSG_EQUIPAMIENTO = 'El equipamiento debe ser "pizarra" o "pantalla".';

function createApp(db) {
  const app = express();
  const listar = {
    todas: db.prepare('SELECT id, nombre, capacidad, pizarra, pantalla FROM salas WHERE activa = 1 AND capacidad >= ? AND (? IS NULL OR (? = \'pizarra\' AND pizarra = 1) OR (? = \'pantalla\' AND pantalla = 1)) ORDER BY nombre'),
  };

  app.get('/api/salas', (req, res) => {
    const { capacidadMin, equipamiento } = req.query;
    // Absent or empty means "no filter"; a repeated parameter (array) is invalid.
    const min = capacidadMin === undefined || capacidadMin === '' ? null : capacidadMin;
    if (min !== null && !(typeof min === 'string' && /^\d{1,3}$/.test(min))) {
      return res.status(400).json({ error: 'capacidad_invalida', field: 'capacidadMin', message: MSG_CAPACIDAD });
    }
    const equip = equipamiento === undefined || equipamiento === '' ? null : equipamiento;
    if (equip !== null && equip !== 'pizarra' && equip !== 'pantalla') {
      return res.status(400).json({ error: 'equipamiento_invalido', field: 'equipamiento', message: MSG_EQUIPAMIENTO });
    }
    const rows = listar.todas.all(Number(min ?? 0), equip, equip, equip);
    const salas = rows.map((r) => ({ id: r.id, nombre: r.nombre, capacidad: r.capacidad, pizarra: r.pizarra === 1, pantalla: r.pantalla === 1 }));
    res.json({ salas });
  });

  app.use(express.static(path.join(__dirname, '..', 'public')));
  return app;
}

module.exports = { createApp };
