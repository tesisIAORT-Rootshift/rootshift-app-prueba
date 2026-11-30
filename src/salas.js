const express = require('express');

const MSG_CAPACIDAD = 'La capacidad mínima debe ser un número entero, 0 o mayor.';
const MSG_EQUIPAMIENTO = 'El equipamiento debe ser "pizarra" o "pantalla".';

// Lista cerrada: valida el filtro y fija el nombre de columna (nunca entrada libre en el SQL).
const EQUIPAMIENTO = { pizarra: 'pizarra', pantalla: 'pantalla' };

function salasRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const { capacidadMin, equipamiento } = req.query;
    const where = ['activa = 1'];
    const params = [];

    if (capacidadMin !== undefined && capacidadMin !== '') {
      if (typeof capacidadMin !== 'string' || !/^\d{1,3}$/.test(capacidadMin)) {
        return res.status(400).json({ error: 'capacidad_invalida', field: 'capacidadMin', message: MSG_CAPACIDAD });
      }
      where.push('capacidad >= ?');
      params.push(Number(capacidadMin));
    }
    if (equipamiento !== undefined && equipamiento !== '') {
      if (typeof equipamiento !== 'string' || !Object.hasOwn(EQUIPAMIENTO, equipamiento)) {
        return res.status(400).json({ error: 'equipamiento_invalido', field: 'equipamiento', message: MSG_EQUIPAMIENTO });
      }
      where.push(`${EQUIPAMIENTO[equipamiento]} = 1`);
    }

    const rows = db
      .prepare(`SELECT id, nombre, capacidad, pizarra, pantalla FROM salas WHERE ${where.join(' AND ')} ORDER BY nombre`)
      .all(...params);
    res.json({
      salas: rows.map((r) => ({ ...r, pizarra: r.pizarra === 1, pantalla: r.pantalla === 1 })),
    });
  });

  return router;
}

module.exports = { salasRouter };
