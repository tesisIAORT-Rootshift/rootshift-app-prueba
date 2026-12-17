// Evals ejecutables de 03-us-checkin (CHECKIN-1 · Hacer check-in).
// Eval del GT: 06-ev-checkin (ground-truth/06-eval-suite/ev-checkin.md) · runner: vitest
// Una prueba por escenario/regla: CHK-01 … CHK-10. Caja negra: app real (node src/server.js), base SQLite nueva por prueba,
// solo por HTTP, con TZ=UTC, APP_NOW y PUT /api/test/clock. Mensajes con igualdad estricta.
import { describe, test, expect, afterEach } from 'vitest';
import { startApp } from './support/app-server.js';

const MSG = Object.freeze({
  sinSesion: 'Iniciá sesión para continuar.',
  admin: 'Solo los estudiantes pueden hacer check-in.',
  idInvalido: 'La reserva indicada no es válida.',
  noExiste: 'Esa reserva no existe.',
  ajena: 'Solo podés hacer check-in en tus propias reservas.',
  yaRealizado: 'Ya hiciste check-in en esta reserva.',
  noActiva: 'Esta reserva no está activa.',
  ventana: 'El check-in solo se puede hacer entre 10 minutos antes y 15 minutos después del inicio.',
  limiteActivas: 'Podés tener como máximo 2 reservas activas.',
  superposicionPropia: 'Ya tenés otra reserva que se pisa con ese horario.',
});

const ADMIN = Object.freeze({ email: 'bedelia@facultad.example', password: 'bedelia-piloto-1' });
const AHORA = '2026-12-14T09:00:00-03:00'; // lunes 09:00 Montevideo
const LUN = '2026-12-14';
const MAR = '2026-12-15';

let app;
afterEach(async () => { if (app) await app.stop(); app = undefined; });
const arrancar = async () => {
  app = await startApp({ env: { TZ: 'UTC', APP_NOW: AHORA, ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password } });
  return app;
};

const pedir = async (method, path, { json, cookie } = {}) => {
  const headers = {};
  if (json !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${app.base}${path}`, { method, headers, body: json === undefined ? undefined : JSON.stringify(json), redirect: 'manual' });
  const text = await res.text();
  let body = {};
  try { body = JSON.parse(text); } catch {}
  return { status: res.status, setCookies: res.headers.getSetCookie(), text, body };
};

const sid = (r) => {
  const c = r.setCookies.find((x) => /^sid=[^;]+/.test(x) && !/^sid=;/.test(x) && !/max-age=0/i.test(x));
  return c ? c.split(';')[0] : null;
};

const entrar = async (email, password) => {
  const r = await pedir('POST', '/api/login', { json: { email, password } });
  expect(r.status, `precondición: login ${email}`).toBe(200);
  const c = sid(r);
  expect(c, `precondición: cookie sid de ${email}`).toBeTruthy();
  return c;
};

let nEst = 0;
const estudiante = async () => {
  nEst += 1;
  const u = { email: `chk-est${nEst}@facultad.example`, password: `clave-chk-${nEst}` };
  const r = await pedir('POST', '/api/registro', { json: u });
  expect(r.status, `precondición: registrar ${u.email}`).toBe(201);
  return { ...u, cookie: await entrar(u.email, u.password) };
};

const comoAdmin = () => entrar(ADMIN.email, ADMIN.password);

const reloj = async (iso) => {
  const r = await pedir('PUT', '/api/test/clock', { json: { now: iso } });
  expect(r.status, `precondición: reloj -> ${iso}`).toBe(204);
};

const salasActivas = () => {
  const rows = app.query('SELECT id, nombre FROM salas WHERE activa = 1 ORDER BY nombre');
  expect(rows.length).toBeGreaterThanOrEqual(2);
  return rows;
};

const reservar = async (cookie, salaId, fecha, inicio, fin) => {
  const r = await pedir('POST', '/api/reservas', { cookie, json: { salaId, fecha, inicio, fin } });
  expect(r.status, `precondición: reservar ${fecha} ${inicio}-${fin}`).toBe(201);
  return r.body;
};

const checkin = (id, cookie) => pedir('POST', `/api/reservas/${id}/checkin`, { cookie });

describe('03-us-checkin', () => {
  test('CHK-01 · Check-in a tiempo (13:55 para 14:00–15:00) → 200 en_curso y sigue ocupando la sala', async () => {
    await arrancar();
    const [s1] = salasActivas();
    const e1 = await estudiante();
    const e2 = await estudiante();
    const resv = await reservar(e1.cookie, s1.id, MAR, '14:00', '15:00');

    await reloj('2026-12-15T13:55:00-03:00');
    const r = await checkin(resv.id, e1.cookie);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      id: resv.id,
      salaId: s1.id,
      fecha: MAR,
      inicio: '14:00',
      fin: '15:00',
      estado: 'en_curso',
    });

    // La reserva en_curso sigue ocupando la franja en disponibilidad y bloquea solapamientos
    const disp = await pedir('GET', `/api/disponibilidad?fecha=${MAR}`, { cookie: e2.cookie });
    expect(disp.status).toBe(200);
    const salaDisp = disp.body.salas.find((s) => s.id === s1.id);
    expect(salaDisp.ocupadas).toContain('14:00');
    expect(salaDisp.ocupadas).toContain('14:30');

    const solapa = await pedir('POST', '/api/reservas', {
      cookie: e2.cookie,
      json: { salaId: s1.id, fecha: MAR, inicio: '14:30', fin: '15:30' },
    });
    expect(solapa.status).toBe(409);
  });

  test('CHK-02 · Borde inferior inclusivo (−10 min exactos): 13:49:59 falla, 13:50:00 entra', async () => {
    await arrancar();
    const [s1] = salasActivas();
    const e1 = await estudiante();
    const resv = await reservar(e1.cookie, s1.id, MAR, '14:00', '15:00');

    await reloj('2026-12-15T13:49:59-03:00');
    const antes = await checkin(resv.id, e1.cookie);
    expect(antes.status).toBe(409);
    expect(antes.body).toEqual({ error: 'fuera_de_ventana', field: null, message: MSG.ventana });

    await reloj('2026-12-15T13:50:00-03:00');
    const justo = await checkin(resv.id, e1.cookie);
    expect(justo.status).toBe(200);
    expect(justo.body.estado).toBe('en_curso');
  });

  test('CHK-03 · Borde superior inclusivo (+15 min exactos, decisión 0004): 14:15:00 entra', async () => {
    await arrancar();
    const [s1] = salasActivas();
    const e1 = await estudiante();
    const resv = await reservar(e1.cookie, s1.id, MAR, '14:00', '15:00');

    await reloj('2026-12-15T14:15:00-03:00');
    const r = await checkin(resv.id, e1.cookie);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      id: resv.id,
      salaId: s1.id,
      fecha: MAR,
      inicio: '14:00',
      fin: '15:00',
      estado: 'en_curso',
    });
  });

  test('CHK-04 · Fuera de ventana tarde (14:15:01 y 14:16:00) → 409 fuera_de_ventana, no cambia a en_curso', async () => {
    await arrancar();
    const [s1] = salasActivas();
    const e1 = await estudiante();
    const resv = await reservar(e1.cookie, s1.id, MAR, '14:00', '15:00');

    await reloj('2026-12-15T14:15:01-03:00');
    const r1 = await checkin(resv.id, e1.cookie);
    expect(r1.status).toBe(409);
    expect(r1.body).toEqual({ error: 'fuera_de_ventana', field: null, message: MSG.ventana });

    await reloj('2026-12-15T14:16:00-03:00');
    const r2 = await checkin(resv.id, e1.cookie);
    expect(r2.status).toBe(409);
    expect(r2.body).toEqual({ error: 'fuera_de_ventana', field: null, message: MSG.ventana });

    // Verificar sin tocar la base: volviendo a ventana, el dueño todavía puede hacer check-in (no quedó en_curso)
    await reloj('2026-12-15T14:00:00-03:00');
    const sigueActiva = await checkin(resv.id, e1.cookie);
    expect(sigueActiva.status).toBe(200);
    expect(sigueActiva.body.estado).toBe('en_curso');
  });

  test('CHK-05 · Check-in repetido sobre reserva ya en_curso → 409 checkin_ya_realizado', async () => {
    await arrancar();
    const [s1] = salasActivas();
    const e1 = await estudiante();
    const resv = await reservar(e1.cookie, s1.id, MAR, '14:00', '15:00');

    await reloj('2026-12-15T14:00:00-03:00');
    const first = await checkin(resv.id, e1.cookie);
    expect(first.status).toBe(200);

    const second = await checkin(resv.id, e1.cookie);
    expect(second.status).toBe(409);
    expect(second.body).toEqual({ error: 'checkin_ya_realizado', field: null, message: MSG.yaRealizado });
  });

  test('CHK-06 · Permisos y reserva ajena: sin sesión 401, admin 403, otro estudiante 403 sin alterar estado', async () => {
    await arrancar();
    const [s1] = salasActivas();
    const e1 = await estudiante();
    const e2 = await estudiante();
    const adminCookie = await comoAdmin();
    const resv = await reservar(e1.cookie, s1.id, MAR, '14:00', '15:00');

    await reloj('2026-12-15T14:00:00-03:00');
    const anon = await checkin(resv.id);
    expect(anon.status).toBe(401);
    expect(anon.body).toEqual({ error: 'unauthenticated', field: null, message: MSG.sinSesion });

    const adm = await checkin(resv.id, adminCookie);
    expect(adm.status).toBe(403);
    expect(adm.body).toEqual({ error: 'forbidden', field: null, message: MSG.admin });

    const ajeno = await checkin(resv.id, e2.cookie);
    expect(ajeno.status).toBe(403);
    expect(ajeno.body).toEqual({ error: 'forbidden', field: null, message: MSG.ajena });

    // El dueño todavía puede hacer check-in porque los intentos rechazados no cambiaron el estado
    const ok = await checkin(resv.id, e1.cookie);
    expect(ok.status).toBe(200);
    expect(ok.body.estado).toBe('en_curso');
  });

  test('CHK-07 · Reserva inexistente (404) e id inválido (400)', async () => {
    await arrancar();
    const e1 = await estudiante();

    const nf = await checkin(999999, e1.cookie);
    expect(nf.status).toBe(404);
    expect(nf.body).toEqual({ error: 'reserva_not_found', field: null, message: MSG.noExiste });

    for (const bad of ['abc', '0', '-5']) {
      const r = await checkin(bad, e1.cookie);
      expect(r.status, `id=${bad}`).toBe(400);
      expect(r.body).toEqual({ error: 'bad_request', field: 'id', message: MSG.idInvalido });
    }
  });

  test('CHK-08 · Zona horaria (app con TZ=UTC): reserva lunes 21:30–22:00 (martes 00:30 UTC) respeta Montevideo', async () => {
    await arrancar();
    const [s1, s2] = salasActivas();
    const e1 = await estudiante();
    const e2 = await estudiante();
    const r1 = await reservar(e1.cookie, s1.id, LUN, '21:30', '22:00');
    const r2 = await reservar(e2.cookie, s2.id, LUN, '21:30', '22:00');

    // 21:19:59 Montevideo = 00:19:59 UTC del día siguiente -> fuera de ventana
    await reloj('2026-12-14T21:19:59-03:00');
    const temprano = await checkin(r1.id, e1.cookie);
    expect(temprano.status).toBe(409);
    expect(temprano.body.error).toBe('fuera_de_ventana');

    // 21:20:00 Montevideo = 00:20:00 UTC del martes -> borde -10 exacto -> entra
    await reloj('2026-12-14T21:20:00-03:00');
    const ok = await checkin(r1.id, e1.cookie);
    expect(ok.status).toBe(200);
    expect(ok.body.estado).toBe('en_curso');

    // 21:45:01 Montevideo = 00:45:01 UTC del martes -> fuera de ventana (+15m01s)
    await reloj('2026-12-14T21:45:01-03:00');
    const tarde = await checkin(r2.id, e2.cookie);
    expect(tarde.status).toBe(409);
    expect(tarde.body.error).toBe('fuera_de_ventana');
  });

  test('CHK-09 · Reserva en_curso cuenta como activa para RN-6 (1 en_curso + 1 activa → 3.ª da 409 limite_activas)', async () => {
    await arrancar();
    const [s1, s2] = salasActivas();
    const e1 = await estudiante();
    const r1 = await reservar(e1.cookie, s1.id, MAR, '14:00', '15:00');
    await reservar(e1.cookie, s2.id, MAR, '16:00', '17:00');

    await reloj('2026-12-15T14:00:00-03:00');
    const chk = await checkin(r1.id, e1.cookie);
    expect(chk.status).toBe(200);
    expect(chk.body.estado).toBe('en_curso');

    const tercera = await pedir('POST', '/api/reservas', {
      cookie: e1.cookie,
      json: { salaId: s1.id, fecha: MAR, inicio: '18:00', fin: '19:00' },
    });
    expect(tercera.status).toBe(409);
    expect(tercera.body).toEqual({
      error: 'limite_activas',
      field: null,
      message: MSG.limiteActivas,
    });
  });

  test('CHK-10 · Reserva en_curso cuenta como activa para RN-7 (superposición propia en otra sala → 409 superposicion_propia)', async () => {
    await arrancar();
    const [s1, s2] = salasActivas();
    const e1 = await estudiante();
    const r1 = await reservar(e1.cookie, s1.id, MAR, '14:00', '15:00');

    await reloj('2026-12-15T13:55:00-03:00');
    const chk = await checkin(r1.id, e1.cookie);
    expect(chk.status).toBe(200);
    expect(chk.body.estado).toBe('en_curso');

    const solapa = await pedir('POST', '/api/reservas', {
      cookie: e1.cookie,
      json: { salaId: s2.id, fecha: MAR, inicio: '14:30', fin: '15:30' },
    });
    expect(solapa.status).toBe(409);
    expect(solapa.body).toEqual({
      error: 'superposicion_propia',
      field: null,
      message: MSG.superposicionPropia,
    });
  });
});
