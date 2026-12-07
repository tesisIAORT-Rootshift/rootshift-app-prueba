// Evals ejecutables de 03-us-filtrar-salas (SALAS-2 · Filtrar salas activas).
// Eval del GT: 06-ev-filtrar-salas (ground-truth/06-eval-suite/ev-filtrar-salas.md) · runner: vitest
// Una prueba por escenario de aceptación (FIL-01 … FIL-05) + invariantes (FIL-06, FIL-07).
// Caja negra: la app real (`node src/server.js`) con sus datos iniciales y una base nueva, solo por HTTP (y jsdom en FIL-05).
// Contrato, datos iniciales y textos exactos: "Reference shapes" de 03-us-filtrar-salas. Las listas esperadas salen
// de esos datos iniciales fijos; los mensajes se comparan con igualdad estricta.
// v2 (con 03-us-login-logout): `/salas.html` es una página protegida, así que FIL-05 primero registra un estudiante
// (POST /api/registro), inicia sesión (POST /api/login) y abre la página con su cookie `sid`. `/api/salas` es pública por
// diseño (contrato de 03-us-login-logout) y el resto de las pruebas no cambia.
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { JSDOM, CookieJar } from 'jsdom';
import { startApp } from './support/app-server.js';

// Datos iniciales fijos (03-us-filtrar-salas › Reference shapes › Datos iniciales): nombre, capacidad, pizarra, pantalla, activa.
const SEED = [
  ['Sala Aconcagua', 4, 1, 0, 1],
  ['Sala Bermejo', 4, 0, 1, 1],
  ['Sala Cerro Torre', 5, 1, 1, 1],
  ['Sala Domuyo', 5, 0, 0, 1],
  ['Sala Fitz Roy', 6, 1, 0, 1],
  ['Sala Llullaillaco', 6, 0, 1, 1],
  ['Sala Mercedario', 8, 1, 1, 1],
  ['Sala Ojos del Salado', 10, 0, 0, 1],
  ['Sala Tronador', 12, 0, 1, 1],
  ['Sala Vinicunca', 8, 1, 1, 0],
  ['Sala Yerupajá', 12, 1, 0, 0],
].map(([nombre, capacidad, pizarra, pantalla, activa]) => ({ nombre, capacidad, pizarra, pantalla, activa }));

// Textos exactos (03-us-filtrar-salas › Reference shapes › Mensajes).
const MSG = Object.freeze({
  equipamiento: 'El equipamiento debe ser "pizarra" o "pantalla".',
  vacio: 'Sin salas que coincidan con los filtros elegidos.',
});

const ordenar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const nombres = (rows) => rows.map((s) => s.nombre).sort(ordenar);
const esperadas = (pred) => nombres(SEED.filter((s) => s.activa === 1 && pred(s)));

// Una sola instancia para las 7 pruebas. Si no arranca, cada prueba falla con ese error (no quedan "skipped"),
// así el reporte cuenta los 7 escenarios como fallados y no como no ejecutados.
let app;
let arranque;
beforeAll(async () => { try { app = await startApp(); } catch (e) { arranque = e; } });
afterAll(async () => { if (app) await app.stop(); });
const conApp = () => { if (arranque) throw arranque; return app; };

const listar = async (qs = '') => {
  conApp();
  const res = await fetch(`${app.base}/api/salas${qs}`);
  let body = {};
  try { body = await res.json(); } catch {}
  return { status: res.status, body };
};
const ok = (r) => {
  expect(r.status).toBe(200);
  expect(Array.isArray(r.body.salas)).toBe(true);
  return nombres(r.body.salas);
};

describe('03-us-filtrar-salas', () => {
  test('FIL-01 · Listar solo activas: sin filtros se ven exactamente las 9 activas y ninguna desactivada', async () => {
    // Precondición: la base arrancó con exactamente los datos iniciales del GT.
    const base = conApp().query('SELECT nombre, capacidad, pizarra, pantalla, activa FROM salas');
    expect([...base].sort((a, b) => ordenar(a.nombre, b.nombre)), 'datos iniciales = lista fija del GT').toEqual(SEED);
    const vistas = ok(await listar());
    expect(vistas).toEqual(esperadas(() => true));
    expect(vistas).toHaveLength(9);
    for (const n of ['Sala Vinicunca', 'Sala Yerupajá']) expect(vistas).not.toContain(n);
    // Forma de cada sala del contrato: { id, nombre, capacidad, pizarra, pantalla } con booleanos.
    const fitz = (await listar()).body.salas.find((s) => s.nombre === 'Sala Fitz Roy');
    expect(fitz).toMatchObject({ nombre: 'Sala Fitz Roy', capacidad: 6, pizarra: true, pantalla: false });
    expect(Number.isInteger(fitz.id)).toBe(true);
  });

  test('FIL-02 · Capacidad mínima 6: solo salas de 6 o más, incluido el borde 6', async () => {
    const vistas = ok(await listar('?capacidadMin=6'));
    expect(vistas).toEqual(['Sala Fitz Roy', 'Sala Llullaillaco', 'Sala Mercedario', 'Sala Ojos del Salado', 'Sala Tronador']);
    expect(vistas).toEqual(esperadas((s) => s.capacidad >= 6));
  });

  test('FIL-03 · Equipamiento pizarra: muestra solo-pizarra y ambos; no solo-pantalla ni sin equipamiento', async () => {
    const vistas = ok(await listar('?equipamiento=pizarra'));
    expect(vistas).toEqual(['Sala Aconcagua', 'Sala Cerro Torre', 'Sala Fitz Roy', 'Sala Mercedario']);
    expect(vistas).toEqual(esperadas((s) => s.pizarra === 1));
  });

  test('FIL-04 · Filtros combinados (AND): capacidad ≥ 6 y pantalla (incluye las que tienen ambos)', async () => {
    const vistas = ok(await listar('?capacidadMin=6&equipamiento=pantalla'));
    expect(vistas).toEqual(['Sala Llullaillaco', 'Sala Mercedario', 'Sala Tronador']);
    expect(vistas).toEqual(esperadas((s) => s.capacidad >= 6 && s.pantalla === 1));
    // AND, no OR: más angosto que cada filtro por separado (5 y 5).
    expect(vistas.length).toBeLessThan(ok(await listar('?capacidadMin=6')).length);
    expect(vistas.length).toBeLessThan(ok(await listar('?equipamiento=pantalla')).length);
  });

  test('FIL-05 · Sin resultados: capacidad mínima 13 → lista vacía y el estado vacío exacto en la página', async () => {
    expect(ok(await listar('?capacidadMin=13'))).toEqual([]);

    // Sesión de estudiante (03-us-login-logout): /salas.html es la home del estudiante y está protegida.
    const est = { email: 'fil05@facultad.example', password: 'clave-fil-05' };
    const reg = await fetch(`${conApp().base}/api/registro`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(est) });
    expect(reg.status, 'precondición: registrar un estudiante (03-us-registro)').toBe(201);
    const ses = await fetch(`${app.base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(est), redirect: 'manual' });
    expect(ses.status, 'precondición: iniciar sesión como estudiante (03-us-login-logout)').toBe(200);
    const sid = (ses.headers.getSetCookie().find((c) => /^sid=[^;]+/.test(c)) || '').split(';')[0];
    expect(sid, 'precondición: el login devuelve la cookie sid').toBeTruthy();
    const cookieJar = new CookieJar();
    cookieJar.setCookieSync(`${sid}; Path=/`, app.base);

    // La página real de salas, con su script, contra la API real, como la ve un estudiante con sesión.
    const dom = await JSDOM.fromURL(`${app.base}/salas.html`, {
      cookieJar,
      runScripts: 'dangerously',
      resources: 'usable',
      pretendToBeVisual: true,
      // El fetch de la página va a la app real y lleva la cookie, como haría el navegador (mismo origen).
      beforeParse(window) {
        window.fetch = (url, opts = {}) => {
          const headers = new Headers(opts.headers);
          headers.set('Cookie', sid);
          return fetch(new URL(String(url), app.base), { ...opts, headers });
        };
      },
    });
    expect(dom.window.location.pathname, 'con sesión de estudiante /salas.html no redirige').toBe('/salas.html');
    const { document } = dom.window;
    await new Promise((r) => (document.readyState === 'complete' ? r() : dom.window.addEventListener('load', r)));
    const visible = (el) => {
      for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
        if (e.hidden || dom.window.getComputedStyle(e).display === 'none') return false;
      }
      return true;
    };
    const form = document.querySelector('form');
    form.querySelector('input[name="capacidadMin"]').value = '13';
    form.requestSubmit();
    const deadline = Date.now() + 5_000;
    let mensaje;
    while (!mensaje && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
      mensaje = [...document.querySelectorAll('body *')].find(
        (el) => el.children.length === 0 && el.textContent.trim() === MSG.vacio && visible(el),
      );
    }
    expect(mensaje, `la página muestra visible, exacto: "${MSG.vacio}"`).toBeTruthy();
    expect([...document.querySelectorAll('li')].filter(visible)).toHaveLength(0);
    dom.window.close();
  });

  test('FIL-06 · Invariante: equipamiento acepta solo "pizarra" o "pantalla"; "ninguno" no es un filtro', async () => {
    for (const valor of ['ninguno', 'ambos']) {
      const r = await listar(`?equipamiento=${valor}`);
      expect(r.status, `equipamiento=${valor}`).toBe(400);
      expect(r.body.message, `equipamiento=${valor}: texto exacto`).toBe(MSG.equipamiento);
    }
  });

  test('FIL-07 · Invariante: filtrar no modifica datos (las salas quedan igual después de consultar)', async () => {
    const antes = conApp().query('SELECT * FROM salas ORDER BY id');
    for (const qs of ['', '?capacidadMin=6', '?equipamiento=pizarra', '?capacidadMin=6&equipamiento=pantalla', '?equipamiento=ninguno']) {
      await listar(qs);
    }
    expect(app.query('SELECT * FROM salas ORDER BY id')).toEqual(antes);
  });
});
