const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const SRC = fs.readFileSync(path.join(__dirname, '../public/salas.js'), 'utf8');

// Minimal DOM: just what public/salas.js touches.
function makeEl() {
  const el = {
    children: [], textContent: '', hidden: false, value: '', attrs: {}, focused: false, handlers: {},
    setAttribute(k, v) { el.attrs[k] = v; },
    removeAttribute(k) { delete el.attrs[k]; },
    focus() { el.focused = true; },
    append(...c) { el.children.push(...c); },
    replaceChildren(...c) { el.children = c; },
    addEventListener(t, f) { el.handlers[t] = f; },
  };
  return el;
}

function boot(fetchImpl) {
  const els = Object.fromEntries(
    ['form', 'capacidadMin', 'equipamiento', 'filter-error', 'summary', 'results', 'empty'].map((id) => [id, makeEl()]),
  );
  const document = { getElementById: (id) => els[id], createElement: () => makeEl() };
  vm.runInNewContext(SRC, { document, fetch: fetchImpl, URLSearchParams, console });
  return els;
}

const reply = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body });
const settle = () => new Promise((r) => setImmediate(r));

test('lista con resultados: oculta el estado vacío y resume el conteo', async () => {
  const els = boot(() => reply(200, { salas: [{ nombre: 'A', capacidad: 4, pizarra: true, pantalla: false }] }));
  await settle();
  assert.equal(els.empty.hidden, true);
  assert.equal(els.results.children.length, 1);
  assert.equal(els.summary.textContent, '1 sala encontrada.');
});

test('sin resultados: muestra el estado vacío y el resumen', async () => {
  const els = boot(() => reply(200, { salas: [] }));
  await settle();
  assert.equal(els.empty.hidden, false);
  assert.equal(els.summary.textContent, 'Sin salas que coincidan.');
  assert.equal(els.results.children.length, 0);
});

test('error de capacidad: texto, aria-invalid y foco; sin estado vacío', async () => {
  const els = boot(() => reply(400, { field: 'capacidadMin', message: 'Capacidad inválida' }));
  await settle();
  assert.equal(els['filter-error'].textContent, 'Capacidad inválida');
  assert.equal(els.capacidadMin.attrs['aria-invalid'], 'true');
  assert.equal(els.capacidadMin.focused, true);
  assert.equal(els.empty.hidden, true);
  assert.equal(els.summary.textContent, '');
});

test('respuesta sin salas como arreglo muestra el error genérico', async () => {
  const els = boot(() => reply(200, { nope: 1 }));
  await settle();
  assert.match(els['filter-error'].textContent, /No pudimos cargar/);
  assert.equal(els.empty.hidden, true);
});

test('error de red limpia resultados previos y muestra el error', async () => {
  let n = 0;
  const els = boot(() => (n++ === 0 ? reply(200, { salas: [{ nombre: 'A', capacidad: 4 }] }) : Promise.reject(new Error('down'))));
  await settle();
  els.form.handlers.submit({ preventDefault() {} });
  await settle();
  assert.match(els['filter-error'].textContent, /conectar/);
  assert.equal(els.results.children.length, 0);
  assert.equal(els.summary.textContent, '');
});

test('una respuesta vieja que llega tarde no pisa la más reciente', async () => {
  const pending = [];
  const els = boot(() => new Promise((r) => pending.push(r)));
  els.form.handlers.submit({ preventDefault() {} });
  const ok = (salas) => ({ ok: true, status: 200, json: async () => ({ salas }) });
  pending[1](ok([{ nombre: 'Nueva', capacidad: 4 }]));
  await settle();
  pending[0](ok([]));
  await settle();
  assert.equal(els.results.children.length, 1);
  assert.equal(els.empty.hidden, true);
});

test('un rechazo viejo que llega tarde no pisa la respuesta más reciente', async () => {
  const pending = [];
  const rejects = [];
  const els = boot(() => new Promise((res, rej) => { pending.push(res); rejects.push(rej); }));
  els.form.handlers.submit({ preventDefault() {} });
  pending[1]({ ok: true, status: 200, json: async () => ({ salas: [{ nombre: 'Nueva', capacidad: 4 }] }) });
  await settle();
  rejects[0](new Error('down'));
  await settle();
  assert.equal(els.results.children.length, 1);
  assert.equal(els['filter-error'].textContent, '');
});

test('un 200 con field pero sin salas no marca aria-invalid', async () => {
  const els = boot(() => reply(200, { field: 'capacidadMin' }));
  await settle();
  assert.equal(els.capacidadMin.attrs['aria-invalid'], undefined);
  assert.equal(els.capacidadMin.focused, false);
});

test('salas.html contiene los ids que usa salas.js y capacidadMin tiene min=1 sin max', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/salas.html'), 'utf8');
  for (const id of ['form', 'capacidadMin', 'equipamiento', 'filter-error', 'summary', 'results', 'empty']) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
  const input = html.match(/<input[^>]*id="capacidadMin"[^>]*>/)[0];
  assert.match(input, /\smin="1"/);
  assert.doesNotMatch(input, /\smax=/);
});
