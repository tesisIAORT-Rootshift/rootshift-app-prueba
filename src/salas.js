const { fail } = require('./validation');

const MIN_CAPACITY = 2;
const MAX_CAPACITY = 12;

// Filter value -> column; the only place a filter value reaches SQL.
const EQUIPMENT_COLUMN = Object.freeze({ pizarra: 'pizarra', pantalla: 'pantalla' });
const EQUIPAMIENTO = Object.freeze(Object.keys(EQUIPMENT_COLUMN));

const MSG = {
  capacidad: 'La capacidad mínima debe ser un número entero, 0 o mayor.',
  equipamiento: 'El equipamiento debe ser "pizarra" o "pantalla".',
};

// An absent or empty param means "no filter"; anything else must be valid.
function parseFilters(query) {
  const { capacidadMin, equipamiento } = query;
  const filters = { capacidadMin: null, equipamiento: null };

  if (capacidadMin !== undefined && capacidadMin !== '') {
    const n = typeof capacidadMin === 'string' && /^\d{1,3}$/.test(capacidadMin) ? Number(capacidadMin) : NaN;
    if (!Number.isInteger(n)) {
      return fail('capacidad_invalida', 'capacidadMin', MSG.capacidad);
    }
    filters.capacidadMin = n;
  }
  if (equipamiento !== undefined && equipamiento !== '') {
    if (typeof equipamiento !== 'string' || !EQUIPAMIENTO.includes(equipamiento)) {
      return fail('equipamiento_invalido', 'equipamiento', MSG.equipamiento);
    }
    filters.equipamiento = equipamiento;
  }
  return { ok: true, value: filters };
}

// Only active rooms are ever listed; filters narrow the set and combine with AND.
// A room with both pieces of equipment matches either filter value.
function listActive(db, { capacidadMin, equipamiento }) {
  const where = ['activa = 1'];
  const params = [];
  if (capacidadMin !== null) {
    where.push('capacidad >= ?');
    params.push(capacidadMin);
  }
  if (equipamiento !== null) {
    if (!Object.hasOwn(EQUIPMENT_COLUMN, equipamiento)) throw new Error(`unknown equipment filter: ${equipamiento}`);
    where.push(`${EQUIPMENT_COLUMN[equipamiento]} = 1`);
  }
  const rows = db
    .prepare(`SELECT id, nombre, capacidad, pizarra, pantalla FROM salas WHERE ${where.join(' AND ')} ORDER BY nombre`)
    .all(...params);
  return rows.map((r) => ({
    id: r.id,
    nombre: r.nombre,
    capacidad: r.capacidad,
    pizarra: r.pizarra === 1,
    pantalla: r.pantalla === 1,
  }));
}

module.exports = { parseFilters, listActive, EQUIPAMIENTO, MIN_CAPACITY, MAX_CAPACITY };
