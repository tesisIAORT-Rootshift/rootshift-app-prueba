// Evals ejecutables de 03-us-reservar-franja (RESERVA-1 · Reservar una franja).
// Eval del GT: 06-ev-reservar-franja (ground-truth/06-eval-suite/ev-reservar-franja.md) · runner: vitest
// Una prueba por regla/escenario: RES-01 … RES-11 y RES-13 (RES-12 salió: el reloj lo da la base 2, commit B, y se prueba
// en los tests propios de ese commit). Caja negra: la app real (`node src/server.js`) con una base nueva por prueba, solo por
// HTTP (cookies a mano, sin seguir redirecciones). Todas corren con TZ=UTC y APP_NOW = lunes 2026-12-14 09:00 de Montevideo,
// salvo que la prueba mueva el reloj con PUT /api/test/clock. Montevideo es -03:00 todo el año.
// Contrato y textos exactos: "Reference shapes" de 03-us-reservar-franja. Los mensajes se comparan con igualdad estricta.
// Datos: salas = los datos iniciales fijos de 03-us-filtrar-salas (se leen de la base, solo lectura); estudiantes por
// POST /api/registro y login; admin desde ADMIN_EMAIL / ADMIN_PASSWORD (decisión 0008).
import { describe, test, expect, afterEach } from 'vitest';
import { startApp } from './support/app-server.js';

// Textos exactos (03-us-reservar-franja › Reference shapes › Mensajes).
const MSG = Object.freeze({
  sinSesion: 'Iniciá sesión para continuar.',
  admin: 'Solo los estudiantes pueden reservar.',
  formato: 'Elegí una sala, un día y un horario válidos.',
  sala: 'Esa sala no está disponible.',
  horario: 'Solo podés reservar de lunes a sábado, entre las 08:00 y las 22:00 (hora de Montevideo).',
  franja: 'Las reservas tienen que empezar y terminar en punto o y media.',
  duracion: 'La reserva tiene que durar entre 30 minutos y 2 horas.',
  anticipacion: 'Solo podés reservar desde ahora hasta 7 días hacia adelante; no se puede reservar en el pasado ni una franja que ya empezó.',
  sala_ocupada: 'Esa sala ya tiene una reserva en ese horario.',
  limite_activas: 'Podés tener como máximo 2 reservas activas.',
  superposicion_propia: 'Ya tenés otra reserva que se pisa con ese horario.',
  franja_ocupada: 'Esa franja se acaba de ocupar.',
});
const STATUS = Object.freeze({ horario: 400, franja: 400, duracion: 400, anticipacion: 400, sala_ocupada: 409, limite_activas: 409, superposicion_propia: 409, franja_ocupada: 409 });

// Datos de prueba de una base temporal (no son secretos).
const ADMIN = Object.freeze({ email: 'bedelia@facultad.example', password: 'bedelia-piloto-1' });
const AHORA = '2026-12-14T09:00:00-03:00'; // lunes 09:00 en Montevideo
// Fechas de la semana de prueba (lunes 14 … lunes 21 y martes 22 de diciembre de 2026).
const D = Object.freeze({ lun: '2026-12-14', mar: '2026-12-15', mie: '2026-12-16', jue: '2026-12-17', vie: '2026-12-18', sab: '2026-12-19', dom: '2026-12-20', lunSig: '2026-12-21', marSig: '2026-12-22' });
const FRANJAS = Array.from({ length: 28 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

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
// Registra un estudiante nuevo y devuelve su cookie de sesión.
const estudiante = async () => {
  nEst += 1;
  const u = { email: `res-est${nEst}@facultad.example`, password: `clave-res-${nEst}` };
  const r = await pedir('POST', '/api/registro', { json: u });
  expect(r.status, `precondición: registrar ${u.email}`).toBe(201);
  return { ...u, cookie: await entrar(u.email, u.password) };
};
const comoAdmin = () => entrar(ADMIN.email, ADMIN.password);
// Salas según la base (datos iniciales de 03-us-filtrar-salas): activas por nombre y desactivadas.
const salas = () => {
  const todas = app.query('SELECT id, nombre, activa FROM salas');
  const activas = todas.filter((s) => s.activa === 1).sort((a, b) => (a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0));
  expect(activas.length, 'precondición: al menos 2 salas activas').toBeGreaterThanOrEqual(2);
  return { activas, inactiva: todas.find((s) => s.activa === 0) };
};
const reservar = (quien, salaId, fecha, inicio, fin) => pedir('POST', '/api/reservas', { cookie: quien.cookie ?? quien, json: { salaId, fecha, inicio, fin } });
const ok = (r, salaId, fecha, inicio, fin, que) => {
  expect(r.status, `${que}: ${r.text}`).toBe(201);
  expect(r.body, `${que}: forma exacta`).toEqual({ id: r.body.id, salaId, fecha, inicio, fin, estado: 'activa' });
  expect(Number.isInteger(r.body.id), `${que}: id entero`).toBe(true);
};
const rechazo = (r, code, que) => {
  expect(r.status, `${que}: ${r.text}`).toBe(STATUS[code]);
  expect(r.body.error, `${que}: código`).toBe(code);
  expect(r.body.message, `${que}: texto exacto`).toBe(MSG[code]);
};
const disponibilidad = async (cookie, fecha) => {
  const r = await pedir('GET', `/api/disponibilidad?fecha=${fecha}`, { cookie });
  expect(r.status, `disponibilidad ${fecha}: ${r.text}`).toBe(200);
  return r.body;
};
const ocupadas = (disp, salaId) => {
  const s = disp.salas.find((x) => x.id === salaId);
  expect(s, `disponibilidad: sala ${salaId} listada`).toBeTruthy();
  return s.ocupadas;
};
const moverReloj = async (now) => {
  const r = await pedir('PUT', '/api/test/clock', { json: { now } });
  expect(r.status, `precondición: mover el reloj a ${now} (lo da la base 2)`).toBe(204);
};

describe('03-us-reservar-franja', () => {
  test('RES-01 · Reserva válida: 201 con la forma exacta y la franja queda ocupada al instante para los demás', async () => {
    await arrancar();
    const { activas } = salas();
    const [a] = activas;
    const e1 = await estudiante();
    const e2 = await estudiante();
    ok(await reservar(e1, a.id, D.mar, '10:00', '11:00'), a.id, D.mar, '10:00', '11:00', 'martes 10:00–11:00');
    const d = await disponibilidad(e2.cookie, D.mar);
    expect(d.fecha).toBe(D.mar);
    expect(d.franjas, 'las 28 franjas de 30 min, 08:00 … 21:30').toEqual(FRANJAS);
    expect(d.salas.map((s) => ({ id: s.id, nombre: s.nombre })), 'solo salas activas, por nombre').toEqual(activas.map((s) => ({ id: s.id, nombre: s.nombre })));
    for (const s of d.salas) expect(s.ocupadas, `ocupadas de ${s.nombre}`).toEqual(s.id === a.id ? ['10:00', '10:30'] : []);
    expect(d && JSON.stringify(d).includes(e1.email), 'no muestra quién reservó').toBe(false);
    // El admin también ve la disponibilidad
    expect(ocupadas(await disponibilidad(await comoAdmin(), D.mar), a.id)).toEqual(['10:00', '10:30']);
  });

  test('RES-02 · Contiguas no se pisan (borde RN-5): 10:00–11:00 después de 09:00–10:00 en la misma sala', async () => {
    await arrancar();
    const [a] = salas().activas;
    const e1 = await estudiante();
    const e2 = await estudiante();
    ok(await reservar(e1, a.id, D.mar, '09:00', '10:00'), a.id, D.mar, '09:00', '10:00', 'primera');
    ok(await reservar(e2, a.id, D.mar, '10:00', '11:00'), a.id, D.mar, '10:00', '11:00', 'contigua');
    expect(ocupadas(await disponibilidad(e1.cookie, D.mar), a.id)).toEqual(['09:00', '09:30', '10:00', '10:30']);
  });

  test('RES-03 · RN-1 horario: sábado 08:00–08:30 sí; domingo, antes de 08:00 y después de 22:00 no', async () => {
    await arrancar();
    const [a] = salas().activas;
    const e = await estudiante();
    rechazo(await reservar(e, a.id, D.dom, '10:00', '11:00'), 'horario', 'domingo 10:00–11:00');
    rechazo(await reservar(e, a.id, D.mar, '07:30', '08:00'), 'horario', 'martes 07:30–08:00');
    rechazo(await reservar(e, a.id, D.mar, '21:30', '22:30'), 'horario', 'martes 21:30–22:30');
    ok(await reservar(e, a.id, D.sab, '08:00', '08:30'), a.id, D.sab, '08:00', '08:30', 'sábado 08:00–08:30');
  });

  test('RES-04 · RN-2 franjas: :00 / :30 sí; otros minutos no', async () => {
    await arrancar();
    const [a] = salas().activas;
    const e = await estudiante();
    rechazo(await reservar(e, a.id, D.mar, '09:15', '10:00'), 'franja', 'inicio 09:15');
    rechazo(await reservar(e, a.id, D.mar, '09:00', '09:45'), 'franja', 'fin 09:45');
    ok(await reservar(e, a.id, D.mar, '09:00', '10:30'), a.id, D.mar, '09:00', '10:30', '09:00–10:30');
  });

  test('RES-05 · RN-3 duración: 30 min y 2 h sí; 0 min, fin antes del inicio y 2 h 30 no', async () => {
    await arrancar();
    const [a] = salas().activas;
    const e1 = await estudiante();
    const e2 = await estudiante();
    rechazo(await reservar(e1, a.id, D.mar, '09:00', '09:00'), 'duracion', '0 min');
    rechazo(await reservar(e1, a.id, D.mar, '11:00', '10:00'), 'duracion', 'fin antes del inicio');
    rechazo(await reservar(e1, a.id, D.mar, '09:00', '11:30'), 'duracion', '2 h 30');
    ok(await reservar(e1, a.id, D.mar, '09:00', '09:30'), a.id, D.mar, '09:00', '09:30', '30 min');
    ok(await reservar(e2, a.id, D.mar, '12:00', '14:00'), a.id, D.mar, '12:00', '14:00', '2 h');
  });

  test('RES-06 · RN-4 anticipación: bordes inclusivos (ahora y ahora + 7 días) y lo siguiente a cada borde se rechaza', async () => {
    await arrancar();
    const [a, b] = salas().activas;
    const [e1, e2, e3, e4] = [await estudiante(), await estudiante(), await estudiante(), await estudiante()];
    // ahora = lunes 09:00
    ok(await reservar(e1, a.id, D.lun, '09:00', '09:30'), a.id, D.lun, '09:00', '09:30', 'borde inferior: arranca exactamente ahora');
    ok(await reservar(e2, a.id, D.lunSig, '09:00', '09:30'), a.id, D.lunSig, '09:00', '09:30', 'borde superior: exactamente ahora + 7 días');
    rechazo(await reservar(e3, a.id, D.lunSig, '09:30', '10:00'), 'anticipacion', 'ahora + 7 días y 30 min');
    rechazo(await reservar(e3, a.id, D.marSig, '10:00', '11:00'), 'anticipacion', 'a 8 días');
    ok(await reservar(e3, b.id, D.sab, '18:00', '19:00'), b.id, D.sab, '18:00', '19:00', 'sábado siguiente 18:00–19:00');
    // reloj a las 10:15: la franja de las 10:00 ya empezó; la de las 10:30 todavía no
    await moverReloj('2026-12-14T10:15:00-03:00');
    rechazo(await reservar(e4, b.id, D.lun, '10:00', '11:00'), 'anticipacion', 'franja 10:00 con el reloj a las 10:15');
    rechazo(await reservar(e4, b.id, D.lun, '09:30', '10:00'), 'anticipacion', 'franja en el pasado');
    ok(await reservar(e4, b.id, D.lun, '10:30', '11:00'), b.id, D.lun, '10:30', '11:00', 'franja 10:30 con el reloj a las 10:15');
  });

  test('RES-07 · RN-5 sin superposición en la sala: se pisa por cualquiera de los dos lados → 409', async () => {
    await arrancar();
    const [a, b] = salas().activas;
    const e1 = await estudiante();
    const e2 = await estudiante();
    ok(await reservar(e1, a.id, D.mar, '10:00', '11:00'), a.id, D.mar, '10:00', '11:00', 'existente');
    rechazo(await reservar(e2, a.id, D.mar, '10:30', '11:30'), 'sala_ocupada', '10:30–11:30');
    rechazo(await reservar(e2, a.id, D.mar, '09:30', '10:30'), 'sala_ocupada', '09:30–10:30');
    rechazo(await reservar(e2, a.id, D.mar, '10:00', '10:30'), 'sala_ocupada', '10:00–10:30 (adentro)');
    rechazo(await reservar(e2, a.id, D.mar, '09:30', '11:30'), 'sala_ocupada', '09:30–11:30 (la contiene)');
    ok(await reservar(e2, b.id, D.mar, '10:30', '11:30'), b.id, D.mar, '10:30', '11:30', 'misma hora en otra sala');
  });

  test('RES-08 · RN-6 máximo 2 activas; activa = estado activa y su fin no pasó según now()', async () => {
    await arrancar();
    const [a] = salas().activas;
    const e = await estudiante();
    ok(await reservar(e, a.id, D.mar, '09:00', '10:00'), a.id, D.mar, '09:00', '10:00', 'primera');
    ok(await reservar(e, a.id, D.mie, '09:00', '10:00'), a.id, D.mie, '09:00', '10:00', 'segunda activa');
    rechazo(await reservar(e, a.id, D.jue, '09:00', '10:00'), 'limite_activas', 'tercera activa');
    // martes 10:30: la del martes ya terminó, deja de contar
    await moverReloj('2026-12-15T10:30:00-03:00');
    ok(await reservar(e, a.id, D.jue, '09:00', '10:00'), a.id, D.jue, '09:00', '10:00', 'tercera después de que terminó la primera');
    rechazo(await reservar(e, a.id, D.vie, '09:00', '10:00'), 'limite_activas', 'otra vez 2 activas');
  });

  test('RES-09 · RN-7 sin superposición propia: el mismo estudiante en otra sala a la misma hora → 409', async () => {
    await arrancar();
    const [a, b] = salas().activas;
    const e = await estudiante();
    ok(await reservar(e, a.id, D.mar, '10:00', '11:00'), a.id, D.mar, '10:00', '11:00', 'sala A');
    rechazo(await reservar(e, b.id, D.mar, '10:30', '11:30'), 'superposicion_propia', 'sala B, se pisa');
    ok(await reservar(e, b.id, D.mar, '11:00', '12:00'), b.id, D.mar, '11:00', '12:00', 'sala B, contigua a la propia');
  });

  test('RES-10 · RN-8 concurrencia: pedidos simultáneos que se pisan → exactamente un 201 y una sola reserva (4 rondas)', async () => {
    await arrancar();
    const activas = salas().activas;
    expect(activas.length, 'precondición: al menos 4 salas activas').toBeGreaterThanOrEqual(4);
    // Todas contienen 10:00–10:30, así que cualquier par se pisa. Cuatro rondas, en cuatro salas.
    // Una app nueva por ronda (8 registros por arranque): el límite de /api/registro de la base (20 por minuto e IP,
    // de 03-us-registro) cortaba los 32 registros de una sola tirada con 429 antes de llegar a reservar.
    const rangos = [['09:00', '10:30'], ['09:30', '11:00'], ['10:00', '11:30'], ['10:00', '10:30'], ['09:30', '10:30'], ['10:00', '12:00'], ['08:30', '10:30'], ['10:00', '11:00']];
    for (const [ronda, sala] of activas.slice(0, 4).entries()) {
      if (ronda > 0) { await app.stop(); await arrancar(); }
      const grupo = [];
      for (let i = 0; i < rangos.length; i += 1) grupo.push(await estudiante());
      const rs = await Promise.all(grupo.map((e, i) => reservar(e, sala.id, D.mar, rangos[i][0], rangos[i][1])));
      const ganadores = rs.map((r, i) => [r, i]).filter(([r]) => r.status === 201);
      expect(ganadores.length, `ronda ${ronda + 1}: exactamente un 201 (${rs.map((r) => r.status).join(',')})`).toBe(1);
      for (const r of rs.filter((x) => x.status !== 201)) {
        expect(r.status, `ronda ${ronda + 1}: el que pierde recibe 409`).toBe(409);
        expect(['franja_ocupada', 'sala_ocupada'], `ronda ${ronda + 1}: código del que pierde`).toContain(r.body.error);
        expect(r.body.message, 'texto exacto').toBe(MSG[r.body.error]);
      }
      // Una sola reserva: lo ocupado es exactamente la franja del ganador.
      const [r, i] = ganadores[0];
      ok(r, sala.id, D.mar, rangos[i][0], rangos[i][1], `ronda ${ronda + 1}: ganador`);
      const esperado = FRANJAS.filter((h) => h >= rangos[i][0] && h < rangos[i][1]);
      expect(ocupadas(await disponibilidad(grupo[0].cookie, D.mar), sala.id), `ronda ${ronda + 1}: ocupado = solo la del ganador`).toEqual(esperado);
    }
  });

  test('RES-11 · Acceso y forma: sin sesión 401, admin 403, sala desactivada o inexistente 404, formato inválido 400', async () => {
    await arrancar();
    const { activas, inactiva } = salas();
    const [a] = activas;
    const valido = { salaId: a.id, fecha: D.mar, inicio: '10:00', fin: '11:00' };
    // Sin sesión
    for (const r of [await pedir('POST', '/api/reservas', { json: valido }), await pedir('GET', `/api/disponibilidad?fecha=${D.mar}`)]) {
      expect(r.status, 'sin sesión').toBe(401);
      expect(r.body.message, 'texto exacto').toBe(MSG.sinSesion);
    }
    // Admin no reserva
    const adm = await comoAdmin();
    const ra = await pedir('POST', '/api/reservas', { cookie: adm, json: valido });
    expect(ra.status, 'admin reserva').toBe(403);
    expect(ra.body).toEqual({ error: 'forbidden', field: null, message: MSG.admin });
    // Sala desactivada o inexistente
    const e = await estudiante();
    expect(inactiva, 'precondición: hay una sala desactivada').toBeTruthy();
    for (const salaId of [inactiva.id, 999999]) {
      const r = await reservar(e, salaId, D.mar, '10:00', '11:00');
      expect(r.status, `sala ${salaId}`).toBe(404);
      expect(r.body).toEqual({ error: 'sala_not_found', field: 'salaId', message: MSG.sala });
    }
    // Formato inválido (un campo mal por vez)
    const malos = [
      [{ fecha: D.mar, inicio: '10:00', fin: '11:00' }, 'salaId'],
      [{ ...valido, salaId: String(a.id) }, 'salaId'],
      [{ ...valido, fecha: '2026-02-30' }, 'fecha'],
      [{ ...valido, fecha: '15/12/2026' }, 'fecha'],
      [{ salaId: a.id, inicio: '10:00', fin: '11:00' }, 'fecha'],
      [{ ...valido, inicio: '24:00' }, 'inicio'],
      [{ ...valido, inicio: 1000 }, 'inicio'],
      [{ ...valido, fin: '9:00' }, 'fin'],
    ];
    for (const [json, field] of malos) {
      const r = await pedir('POST', '/api/reservas', { cookie: e.cookie, json });
      expect(r.status, `formato ${JSON.stringify(json)}`).toBe(400);
      expect(r.body, `formato ${JSON.stringify(json)}`).toEqual({ error: 'bad_request', field, message: MSG.formato });
    }
    const rd = await pedir('GET', '/api/disponibilidad?fecha=2026-13-01', { cookie: e.cookie });
    expect(rd.status, 'disponibilidad con fecha inválida').toBe(400);
    expect(rd.body).toMatchObject({ error: 'bad_request', field: 'fecha' });
    // Domingo: sin franjas
    const dom = await disponibilidad(e.cookie, D.dom);
    expect(dom.franjas, 'domingo sin franjas').toEqual([]);
    for (const s of dom.salas) expect(s.ocupadas).toEqual([]);
    // Nada de lo rechazado quedó reservado
    for (const s of (await disponibilidad(e.cookie, D.mar)).salas) expect(s.ocupadas, `ocupadas de ${s.nombre}`).toEqual([]);
  });

  test('RES-13 · Zona horaria (app con TZ=UTC): las fechas y horas son de Montevideo, no del proceso', async () => {
    await arrancar();
    const [a, b] = salas().activas;
    const e1 = await estudiante();
    const e2 = await estudiante();
    // Lunes 21:30–22:00 (ahora = lunes 09:00): en UTC ya es martes; la fecha es la del lunes en la respuesta y en la disponibilidad
    ok(await reservar(e2, b.id, D.lun, '21:30', '22:00'), b.id, D.lun, '21:30', '22:00', 'lunes 21:30–22:00');
    expect(ocupadas(await disponibilidad(e2.cookie, D.lun), b.id), 'ocupadas del lunes').toEqual(['21:30']);
    expect(ocupadas(await disponibilidad(e2.cookie, D.mar), b.id), 'no aparece el martes').toEqual([]);
    // Sábado 21:00–22:00 de Montevideo: en UTC ya es domingo, pero vale (RN-1 en hora de Montevideo). Con el reloj en el
    // sábado 20:45 de Montevideo (23:45 UTC) la franja de las 21:00 todavía no empezó (RN-4 también en hora de Montevideo).
    await moverReloj('2026-12-19T20:45:00-03:00');
    ok(await reservar(e1, a.id, D.sab, '21:00', '22:00'), a.id, D.sab, '21:00', '22:00', 'sábado 21:00–22:00 con el reloj a las 20:45');
    expect(ocupadas(await disponibilidad(e1.cookie, D.sab), a.id), 'ocupadas del sábado').toEqual(['21:00', '21:30']);
    const dom = await disponibilidad(e1.cookie, D.dom);
    expect(dom.franjas, 'el domingo sigue sin franjas').toEqual([]);
    expect(ocupadas(dom, a.id), 'no aparece el domingo').toEqual([]);
  });
});
