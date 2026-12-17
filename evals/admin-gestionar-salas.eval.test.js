// Evals ejecutables de 03-us-admin-gestionar-salas (SALAS-1 · Admin gestiona salas).
// Eval del GT: 06-ev-admin-gestionar-salas (ground-truth/06-eval-suite/ev-admin-gestionar-salas.md) · runner: vitest
// Una prueba por escenario/regla: ADM-01 … ADM-08. Caja negra: app real (node src/server.js), base SQLite nueva por prueba,
// solo por HTTP, con TZ=UTC, APP_NOW, ADMIN_EMAIL/ADMIN_PASSWORD y PUT /api/test/clock. Mensajes con igualdad estricta.
import { describe, test, expect, afterEach } from 'vitest';
import { startApp } from './support/app-server.js';

const MSG = Object.freeze({
  sinSesion: 'Iniciá sesión para continuar.',
  soloAdmin: 'Solo el administrador puede gestionar salas.',
  idInvalido: 'La sala indicada no es válida.',
  noExiste: 'Esa sala no existe.',
  nombreInvalido: 'El nombre de la sala es obligatorio.',
  nombreDuplicado: 'Ya existe una sala con ese nombre.',
  capacidadInvalida: 'La capacidad debe ser un número entero entre 2 y 12.',
  equipamientoInvalido: 'El equipamiento debe indicarse con valores booleanos (pizarra y pantalla).',
  futuras: (n) =>
    n === 1
      ? 'No se puede desactivar la sala porque tiene 1 reserva futura.'
      : `No se puede desactivar la sala porque tiene ${n} reservas futuras.`,
});

const ADMIN = Object.freeze({ email: 'bedelia@facultad.example', password: 'bedelia-piloto-1' });
const AHORA = '2026-12-14T09:00:00-03:00'; // lunes 09:00 Montevideo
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
  return { status: res.status, location: res.headers.get('location'), setCookies: res.headers.getSetCookie(), text, body };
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
  const u = { email: `adm-est${nEst}@facultad.example`, password: `clave-adm-${nEst}` };
  const r = await pedir('POST', '/api/registro', { json: u });
  expect(r.status, `precondición: registrar ${u.email}`).toBe(201);
  return { ...u, cookie: await entrar(u.email, u.password) };
};

const comoAdmin = () => entrar(ADMIN.email, ADMIN.password);

const reloj = async (iso) => {
  const r = await pedir('PUT', '/api/test/clock', { json: { now: iso } });
  expect(r.status, `precondición: reloj -> ${iso}`).toBe(204);
};

describe('03-us-admin-gestionar-salas', () => {
  test('ADM-01 · Crear sala válida (4 combinaciones de equipamiento) → 201 activa, visible a estudiantes y reservable', async () => {
    await arrancar();
    const admin = await comoAdmin();
    const est = await estudiante();

    const casos = [
      { nombre: 'Sala Nueva Pizarra', capacidad: 4, pizarra: true, pantalla: false },
      { nombre: 'Sala Nueva Pantalla', capacidad: 6, pizarra: false, pantalla: true },
      { nombre: 'Sala Nueva Ambas', capacidad: 8, pizarra: true, pantalla: true },
      { nombre: 'Sala Nueva Ninguna', capacidad: 2, pizarra: false, pantalla: false },
    ];
    const creadas = [];
    for (const c of casos) {
      const r = await pedir('POST', '/api/admin/salas', { cookie: admin, json: c });
      expect(r.status, c.nombre).toBe(201);
      expect(r.body).toEqual({ id: expect.any(Number), ...c, activa: true });
      creadas.push(r.body);
    }

    // Visible para estudiantes en GET /api/salas y filtrable
    const cat = await pedir('GET', '/api/salas?capacidadMin=8&equipamiento=pantalla', { cookie: est.cookie });
    expect(cat.status).toBe(200);
    expect(cat.body.salas.some((s) => s.id === creadas[2].id && s.nombre === 'Sala Nueva Ambas')).toBe(true);

    // Acepta reservas
    const resv = await pedir('POST', '/api/reservas', {
      cookie: est.cookie,
      json: { salaId: creadas[0].id, fecha: MAR, inicio: '10:00', fin: '11:00' },
    });
    expect(resv.status).toBe(201);
  });

  test('ADM-02 · Nombre duplicado (exacto y case-insensitive / espacios) al crear y editar → 409; conservar propio nombre → 200', async () => {
    await arrancar();
    const admin = await comoAdmin();

    const c1 = await pedir('POST', '/api/admin/salas', {
      cookie: admin,
      json: { nombre: 'Sala Unica', capacidad: 6, pizarra: true, pantalla: false },
    });
    expect(c1.status).toBe(201);

    for (const dup of ['Sala Unica', 'sala unica', '  SALA UNICA  ']) {
      const r = await pedir('POST', '/api/admin/salas', {
        cookie: admin,
        json: { nombre: dup, capacidad: 4, pizarra: false, pantalla: false },
      });
      expect(r.status, `crear dup="${dup}"`).toBe(409);
      expect(r.body).toEqual({ error: 'nombre_duplicado', field: 'nombre', message: MSG.nombreDuplicado });
    }

    // Editar conservando el propio nombre (incluso cambiando capacidad) -> 200
    const selfEdit = await pedir('PUT', `/api/admin/salas/${c1.body.id}`, {
      cookie: admin,
      json: { nombre: 'Sala Unica', capacidad: 10, pizarra: true, pantalla: true },
    });
    expect(selfEdit.status).toBe(200);
    expect(selfEdit.body.capacidad).toBe(10);

    // Editar hacia el nombre de otra sala ya existente (seed) -> 409
    const dupEdit = await pedir('PUT', `/api/admin/salas/${c1.body.id}`, {
      cookie: admin,
      json: { nombre: 'sala aconcagua', capacidad: 10, pizarra: true, pantalla: true },
    });
    expect(dupEdit.status).toBe(409);
    expect(dupEdit.body).toEqual({ error: 'nombre_duplicado', field: 'nombre', message: MSG.nombreDuplicado });
  });

  test('ADM-03 · Validación de capacidad (2..12), nombre y equipamiento al crear y editar', async () => {
    await arrancar();
    const admin = await comoAdmin();

    // Bordes válidos: 2 y 12
    const b2 = await pedir('POST', '/api/admin/salas', {
      cookie: admin,
      json: { nombre: 'Sala Borde 2', capacidad: 2, pizarra: false, pantalla: false },
    });
    expect(b2.status).toBe(201);
    const b12 = await pedir('PUT', `/api/admin/salas/${b2.body.id}`, {
      cookie: admin,
      json: { nombre: 'Sala Borde 12', capacidad: 12, pizarra: true, pantalla: false },
    });
    expect(b12.status).toBe(200);

    // Capacidades inválidas
    for (const cap of [1, 13, 0, -3, 4.5, '6']) {
      const r = await pedir('POST', '/api/admin/salas', {
        cookie: admin,
        json: { nombre: `Sala BadCap ${cap}`, capacidad: cap, pizarra: false, pantalla: false },
      });
      expect(r.status, `cap=${cap}`).toBe(400);
      expect(r.body).toEqual({ error: 'capacidad_invalida', field: 'capacidad', message: MSG.capacidadInvalida });
    }

    // Nombre vacío / solo espacios
    for (const nombre of ['', '   ', null]) {
      const r = await pedir('POST', '/api/admin/salas', {
        cookie: admin,
        json: { nombre, capacidad: 4, pizarra: false, pantalla: false },
      });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: 'nombre_invalido', field: 'nombre', message: MSG.nombreInvalido });
    }

    // Equipamiento no booleano
    const badPiz = await pedir('POST', '/api/admin/salas', {
      cookie: admin,
      json: { nombre: 'Sala BadPiz', capacidad: 4, pizarra: 'si', pantalla: false },
    });
    expect(badPiz.status).toBe(400);
    expect(badPiz.body).toEqual({ error: 'equipamiento_invalido', field: 'pizarra', message: MSG.equipamientoInvalido });

    const badPan = await pedir('PUT', `/api/admin/salas/${b2.body.id}`, {
      cookie: admin,
      json: { nombre: 'Sala Borde 12', capacidad: 6, pizarra: false, pantalla: 1 },
    });
    expect(badPan.status).toBe(400);
    expect(badPan.body).toEqual({ error: 'equipamiento_invalido', field: 'pantalla', message: MSG.equipamientoInvalido });
  });

  test('ADM-04 · Editar sala existente actualiza el catálogo de estudiantes; id inválido 400 e inexistente 404', async () => {
    await arrancar();
    const admin = await comoAdmin();
    const est = await estudiante();

    const s1 = app.query('SELECT id FROM salas WHERE activa = 1 ORDER BY nombre LIMIT 1')[0];
    const upd = await pedir('PUT', `/api/admin/salas/${s1.id}`, {
      cookie: admin,
      json: { nombre: '  Sala Editada  ', capacidad: 11, pizarra: true, pantalla: true },
    });
    expect(upd.status).toBe(200);
    expect(upd.body).toEqual({
      id: s1.id,
      nombre: 'Sala Editada',
      capacidad: 11,
      pizarra: true,
      pantalla: true,
      activa: true,
    });

    const cat = await pedir('GET', '/api/salas', { cookie: est.cookie });
    const found = cat.body.salas.find((s) => s.id === s1.id);
    expect(found).toEqual({ id: s1.id, nombre: 'Sala Editada', capacidad: 11, pizarra: true, pantalla: true });

    const badId = await pedir('PUT', '/api/admin/salas/abc', {
      cookie: admin,
      json: { nombre: 'X', capacidad: 4, pizarra: false, pantalla: false },
    });
    expect(badId.status).toBe(400);
    expect(badId.body).toEqual({ error: 'bad_request', field: 'id', message: MSG.idInvalido });

    const nf = await pedir('PUT', '/api/admin/salas/999999', {
      cookie: admin,
      json: { nombre: 'X', capacidad: 4, pizarra: false, pantalla: false },
    });
    expect(nf.status).toBe(404);
    expect(nf.body).toEqual({ error: 'sala_not_found', field: null, message: MSG.noExiste });
  });

  test('ADM-05 · Desactivar sala CON reservas futuras (1 y 2) → 409 con cantidad exacta; la sala sigue activa', async () => {
    await arrancar();
    const admin = await comoAdmin();
    const e1 = await estudiante();
    const e2 = await estudiante();
    const s1 = app.query('SELECT id, nombre FROM salas WHERE activa = 1 ORDER BY nombre LIMIT 1')[0];

    // 1 reserva futura
    const r1 = await pedir('POST', '/api/reservas', {
      cookie: e1.cookie,
      json: { salaId: s1.id, fecha: MAR, inicio: '10:00', fin: '11:00' },
    });
    expect(r1.status).toBe(201);

    const d1 = await pedir('POST', `/api/admin/salas/${s1.id}/desactivar`, { cookie: admin });
    expect(d1.status).toBe(409);
    expect(d1.body).toEqual({
      error: 'sala_con_reservas_futuras',
      field: null,
      count: 1,
      message: MSG.futuras(1),
    });

    // 2 reservas futuras
    const r2 = await pedir('POST', '/api/reservas', {
      cookie: e2.cookie,
      json: { salaId: s1.id, fecha: MAR, inicio: '12:00', fin: '13:00' },
    });
    expect(r2.status).toBe(201);

    const d2 = await pedir('POST', `/api/admin/salas/${s1.id}/desactivar`, { cookie: admin });
    expect(d2.status).toBe(409);
    expect(d2.body).toEqual({
      error: 'sala_con_reservas_futuras',
      field: null,
      count: 2,
      message: MSG.futuras(2),
    });

    // Sigue activa en GET /api/salas
    const cat = await pedir('GET', '/api/salas', { cookie: e1.cookie });
    expect(cat.body.salas.some((s) => s.id === s1.id)).toBe(true);
  });

  test('ADM-06 · Desactivar sala SIN reservas futuras (incluye reserva ya pasada) → 200 activa:false, oculta y no reservable', async () => {
    await arrancar();
    const admin = await comoAdmin();
    const e1 = await estudiante();
    const s1 = app.query('SELECT id, nombre FROM salas WHERE activa = 1 ORDER BY nombre LIMIT 1')[0];

    // Reserva el martes 10:00–11:00 y avanzamos reloj al martes 11:00 (ya terminó)
    const r1 = await pedir('POST', '/api/reservas', {
      cookie: e1.cookie,
      json: { salaId: s1.id, fecha: MAR, inicio: '10:00', fin: '11:00' },
    });
    expect(r1.status).toBe(201);
    await reloj('2026-12-15T11:00:00-03:00');

    const des = await pedir('POST', `/api/admin/salas/${s1.id}/desactivar`, { cookie: admin });
    expect(des.status).toBe(200);
    expect(des.body.id).toBe(s1.id);
    expect(des.body.activa).toBe(false);

    // No aparece en GET /api/salas ni en GET /api/disponibilidad
    const cat = await pedir('GET', '/api/salas', { cookie: e1.cookie });
    expect(cat.body.salas.some((s) => s.id === s1.id)).toBe(false);
    const disp = await pedir('GET', `/api/disponibilidad?fecha=${MAR}`, { cookie: e1.cookie });
    expect(disp.body.salas.some((s) => s.id === s1.id)).toBe(false);

    // Sí aparece en GET /api/admin/salas con activa: false
    const admList = await pedir('GET', '/api/admin/salas', { cookie: admin });
    const item = admList.body.salas.find((s) => s.id === s1.id);
    expect(item?.activa).toBe(false);

    // No acepta reservas nuevas (404)
    const nueva = await pedir('POST', '/api/reservas', {
      cookie: e1.cookie,
      json: { salaId: s1.id, fecha: MAR, inicio: '14:00', fin: '15:00' },
    });
    expect(nueva.status).toBe(404);
  });

  test('ADM-07 · Permisos: sin sesión 401/302; estudiante 403 en todos los endpoints y en /admin.html', async () => {
    await arrancar();
    const est = await estudiante();
    const s1 = app.query('SELECT id FROM salas WHERE activa = 1 LIMIT 1')[0];
    const body = { nombre: 'Sala Intruso', capacidad: 4, pizarra: false, pantalla: false };

    const calls = [
      ['GET', '/api/admin/salas'],
      ['POST', '/api/admin/salas', body],
      ['PUT', `/api/admin/salas/${s1.id}`, body],
      ['POST', `/api/admin/salas/${s1.id}/desactivar`],
    ];

    for (const [m, p, j] of calls) {
      const a = await pedir(m, p, { json: j });
      expect(a.status, `anon ${m} ${p}`).toBe(401);
      expect(a.body).toEqual({ error: 'unauthenticated', field: null, message: MSG.sinSesion });

      const e = await pedir(m, p, { cookie: est.cookie, json: j });
      expect(e.status, `est ${m} ${p}`).toBe(403);
      expect(e.body).toEqual({ error: 'forbidden', field: null, message: MSG.soloAdmin });
    }

    const pageAnon = await pedir('GET', '/admin.html');
    expect(pageAnon.status).toBe(302);
    expect(pageAnon.location).toBe('/login.html');

    const pageEst = await pedir('GET', '/admin.html', { cookie: est.cookie });
    expect(pageEst.status).toBe(403);
  });

  test('ADM-08 · Listado admin (GET /api/admin/salas) devuelve activas y desactivadas ordenadas por nombre', async () => {
    await arrancar();
    const admin = await comoAdmin();

    const r = await pedir('GET', '/api/admin/salas', { cookie: admin });
    expect(r.status).toBe(200);
    const dbTodas = app.query('SELECT id, nombre, capacidad, pizarra, pantalla, activa FROM salas ORDER BY nombre');
    expect(r.body.salas).toEqual(
      dbTodas.map((s) => ({
        id: s.id,
        nombre: s.nombre,
        capacidad: s.capacidad,
        pizarra: s.pizarra === 1,
        pantalla: s.pantalla === 1,
        activa: s.activa === 1,
      })),
    );
    expect(r.body.salas.some((s) => s.activa === false)).toBe(true);
    expect(r.body.salas.some((s) => s.activa === true)).toBe(true);
  });
});
