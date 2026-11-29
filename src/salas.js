const EQUIPAMIENTO = Object.freeze(['pizarra', 'pantalla']);
const MIN_CAPACITY = 2;
const MAX_CAPACITY = 12;

const MSG = {
  capacidad: `La capacidad mínima debe ser un número entero entre ${MIN_CAPACITY} y ${MAX_CAPACITY}.`,
  equipamiento: 'El equipamiento debe ser "pizarra" o "pantalla".',
};

const fail = (error, field, message) => ({ ok: false, error, field, message });

// An absent or empty param means "no filter"; anything else must be valid.
function parseFilters(query) {
  const { capacidadMin, equipamiento } = query;
  const filters = { capacidadMin: null, equipamiento: null };

  if (capacidadMin !== undefined && capacidadMin !== '') {
    const n = typeof capacidadMin === 'string' && /^\d{1,3}$/.test(capacidadMin) ? Number(capacidadMin) : NaN;
    if (!Number.isInteger(n) || n < MIN_CAPACITY || n > MAX_CAPACITY) {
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
  if (equipamiento !== null) where.push(`${equipamiento} = 1`); // value is whitelisted by parseFilters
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

module.exports = { parseFilters, listActive, EQUIPAMIENTO };
