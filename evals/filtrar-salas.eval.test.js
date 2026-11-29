// Evals ejecutables de 03-us-filtrar-salas (SALAS-2 · Filtrar salas activas).
// Eval del GT: 06-ev-filtrar-salas (ground-truth/06-eval-suite/ev-filtrar-salas.md) · runner: vitest
// Una prueba por escenario de aceptación (FIL-01 … FIL-05) + invariantes (FIL-06, FIL-07).
// Caja negra: la app real (`node src/server.js`) con sus datos iniciales; la respuesta de la API se compara
// contra lo que dice la base (qué salas existen, cuáles están activas), no contra una lista fija.
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { startApp } from './support/app-server.js';

let app;
let salas; // verdad de la base: todas las salas, activas o no
beforeAll(async () => {
  app = await startApp();
  salas = app.query('SELECT nombre, capacidad, pizarra, pantalla, activa FROM salas');
});
afterAll(async () => { await app.stop(); });

const listar = async (qs = '') => {
  const res = await fetch(`${app.base}/api/salas${qs}`);
  let body = {};
  try { body = await res.json(); } catch {}
  return { status: res.status, body };
};
const nombres = (rows) => rows.map((s) => s.nombre).sort();
const activas = (pred = () => true) => nombres(salas.filter((s) => s.activa === 1 && pred(s)));
const ok = (r) => {
  expect(r.status).toBe(200);
  expect(Array.isArray(r.body.salas)).toBe(true);
  return nombres(r.body.salas);
};

describe('03-us-filtrar-salas', () => {
  test('FIL-01 · Listar solo activas: sin filtros se ven todas las activas y ninguna desactivada', async () => {
    const desactivadas = nombres(salas.filter((s) => s.activa === 0));
    expect(desactivadas.length, 'precondición: los datos iniciales traen al menos una sala desactivada').toBeGreaterThan(0);
    const vistas = ok(await listar());
    expect(vistas).toEqual(activas());
    for (const n of desactivadas) expect(vistas).not.toContain(n);
  });

  test('FIL-02 · Capacidad mínima 6: solo salas de 6 o más, incluido el borde 6', async () => {
    expect(activas((s) => s.capacidad === 6).length, 'precondición: hay una activa de capacidad 6').toBeGreaterThan(0);
    expect(activas((s) => s.capacidad < 6).length, 'precondición: hay activas de menos de 6').toBeGreaterThan(0);
    const vistas = ok(await listar('?capacidadMin=6'));
    expect(vistas).toEqual(activas((s) => s.capacidad >= 6));
  });

  test('FIL-03 · Equipamiento pizarra: muestra solo-pizarra y ambos; no solo-pantalla ni sin equipamiento', async () => {
    const ambos = activas((s) => s.pizarra && s.pantalla);
    const soloPantalla = activas((s) => !s.pizarra && s.pantalla);
    const ninguno = activas((s) => !s.pizarra && !s.pantalla);
    for (const [k, v] of Object.entries({ ambos, soloPantalla, ninguno })) {
      expect(v.length, `precondición: hay salas activas "${k}"`).toBeGreaterThan(0);
    }
    const vistas = ok(await listar('?equipamiento=pizarra'));
    expect(vistas).toEqual(activas((s) => s.pizarra === 1));
    for (const n of ambos) expect(vistas).toContain(n);
    for (const n of [...soloPantalla, ...ninguno]) expect(vistas).not.toContain(n);
  });

  test('FIL-04 · Filtros combinados (AND): capacidad ≥ 6 y pantalla (incluye las que tienen ambos)', async () => {
    const vistas = ok(await listar('?capacidadMin=6&equipamiento=pantalla'));
    const esperadas = activas((s) => s.capacidad >= 6 && s.pantalla === 1);
    expect(esperadas.length, 'precondición: alguna sala cumple ambos filtros').toBeGreaterThan(0);
    expect(vistas).toEqual(esperadas);
    // AND, no OR: más angosto que cada filtro por separado.
    expect(vistas.length).toBeLessThan(ok(await listar('?capacidadMin=6')).length);
    expect(vistas.length).toBeLessThan(ok(await listar('?equipamiento=pantalla')).length);
  });

  test('FIL-05 · Sin resultados: un filtro que ninguna activa cumple → lista vacía y estado vacío claro en la página', async () => {
    const sinCoincidencias = Math.max(...salas.filter((s) => s.activa === 1).map((s) => s.capacidad)) + 1;
    expect(ok(await listar(`?capacidadMin=${sinCoincidencias}`))).toEqual([]);

    // La página real de salas, con su script, contra la API real.
    const dom = await JSDOM.fromURL(`${app.base}/salas.html`, {
      runScripts: 'dangerously',
      resources: 'usable',
      pretendToBeVisual: true,
      beforeParse(window) { window.fetch = (url, opts) => fetch(new URL(String(url), app.base), opts); },
    });
    const { document } = dom.window;
    await new Promise((r) => (document.readyState === 'complete' ? r() : dom.window.addEventListener('load', r)));
    const visible = (el) => {
      for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
        if (e.hidden || dom.window.getComputedStyle(e).display === 'none') return false;
      }
      return true;
    };
    const form = document.querySelector('form');
    form.querySelector('[name="capacidadMin"]').value = String(sinCoincidencias);
    form.requestSubmit();
    const deadline = Date.now() + 5_000;
    let mensaje;
    while (!mensaje && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
      mensaje = [...document.querySelectorAll('body *')].find(
        (el) => el.children.length === 0 && /sin salas que coincidan/i.test(el.textContent) && visible(el),
      );
    }
    expect(mensaje, 'la página muestra un estado vacío visible ("Sin salas que coincidan…")').toBeTruthy();
    expect([...document.querySelectorAll('li')].filter(visible)).toHaveLength(0);
    dom.window.close();
  });

  test('FIL-06 · Invariante: equipamiento acepta solo "pizarra" o "pantalla"; "ninguno" no es un filtro', async () => {
    for (const valor of ['ninguno', 'ambos']) {
      const r = await listar(`?equipamiento=${valor}`);
      expect(r.status, `equipamiento=${valor}`).toBeGreaterThanOrEqual(400);
      expect(r.status, `equipamiento=${valor}`).toBeLessThan(500);
    }
  });

  test('FIL-07 · Invariante: filtrar no modifica datos (las salas quedan igual después de consultar)', async () => {
    const antes = app.query('SELECT * FROM salas ORDER BY id');
    for (const qs of ['', '?capacidadMin=6', '?equipamiento=pizarra', '?capacidadMin=6&equipamiento=pantalla', '?equipamiento=ninguno']) {
      await listar(qs);
    }
    expect(app.query('SELECT * FROM salas ORDER BY id')).toEqual(antes);
  });
});
