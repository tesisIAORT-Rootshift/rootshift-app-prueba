// Reloj de la app (base 2, commit B; decisión transversal a). Única fuente de "ahora" para las reglas de tiempo.
// - Sin APP_NOW: now() es la hora real y la ruta de prueba NO existe (404: falla cerrado).
// - Con APP_NOW (ISO con zona, p. ej. 2026-12-14T09:00:00-03:00): now() devuelve ese instante y no avanza solo;
//   PUT /api/test/clock { "now": "<ISO con zona>" } lo mueve (204). ISO inválido → 400.
// Montevideo es -03:00 todo el año; las fechas/horas para mostrar se calculan aparte, con America/Montevideo explícito.
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const parseIso = (v) => (typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : null);

const START = process.env.APP_NOW;
const simulated = START !== undefined && START !== '';
let fixedMs = null;
if (simulated) {
  fixedMs = parseIso(START);
  if (fixedMs === null) throw new Error(`APP_NOW inválido: ${START} (tiene que ser ISO con zona, p. ej. 2026-12-14T09:00:00-03:00)`);
}

function now() {
  return simulated ? new Date(fixedMs) : new Date();
}

function mount(app) {
  if (!simulated) return;
  app.put('/api/test/clock', (req, res) => {
    const ms = parseIso(req.body && req.body.now);
    if (ms === null) return res.status(400).json({ error: 'bad_request', field: 'now', message: 'now tiene que ser una fecha ISO con zona.' });
    fixedMs = ms;
    return res.status(204).end();
  });
}

module.exports = { now, mount, isSimulated: () => simulated };
