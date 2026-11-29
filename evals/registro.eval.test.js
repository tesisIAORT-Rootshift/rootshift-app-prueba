// Evals ejecutables de 03-us-registro (CUENTA-1 · Registro con mail institucional).
// Eval del GT: 06-ev-registro (ground-truth/06-eval-suite/ev-registro.md) · runner: vitest
// Una prueba por escenario de aceptación (REG-01 … REG-09) + el invariante de rol (REG-10).
// Caja negra: la app real (`node src/server.js`) con una base nueva por prueba, solo por HTTP.
// Contrato y textos exactos: "Reference shapes" de 03-us-registro. Los mensajes se comparan con igualdad estricta.
// "Rechazo" = el status del contrato, el `message` exacto y ninguna cuenta creada (el invariante: falla cerrado).
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { startApp } from './support/app-server.js';

// Textos exactos de rechazo, copiados de 03-us-registro › Reference shapes › Mensajes de rechazo.
const MSG = Object.freeze({
  dominio: 'Solo se aceptan mails @facultad.example.',
  duplicado: 'Ese mail ya está registrado.',
  corta: 'La contraseña debe tener al menos 8 caracteres.',
  larga: 'La contraseña no puede superar los 128 caracteres.',
});

let app;
beforeEach(async () => { app = await startApp(); });
afterEach(async () => { await app.stop(); });

const registrar = async (email, password, extra = {}) => {
  const res = await fetch(`${app.base}/api/registro`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, ...extra }),
  });
  let body = {};
  try { body = await res.json(); } catch {}
  return { status: res.status, body };
};
const cuentas = () => app.query('SELECT email, role FROM users');
// Rechazo: status exacto del contrato y `message` idéntico, carácter por carácter.
const rechazado = (r, status, message) => {
  expect(r.status, 'status del rechazo').toBe(status);
  expect(r.body.message, 'texto exacto del rechazo').toBe(message);
};
const creado = (r, email) => {
  expect(r.status, 'status al crear').toBe(201);
  expect(r.body).toMatchObject({ email, role: 'estudiante' });
};

const CLAVE = 'clave123'; // exactamente 8 caracteres: el mínimo permitido

describe('03-us-registro', () => {
  test('REG-01 · Registro exitoso: mail @facultad.example nuevo + contraseña de 8 → cuenta Estudiante', async () => {
    creado(await registrar('ana@facultad.example', CLAVE), 'ana@facultad.example');
    // Guardado es guardado: se verifica en la base, no solo en la respuesta.
    expect(cuentas()).toEqual([{ email: 'ana@facultad.example', role: 'estudiante' }]);
  });

  test('REG-02 · Dominio no permitido: ana@gmail.com se rechaza con "Solo se aceptan mails @facultad.example."', async () => {
    rechazado(await registrar('ana@gmail.com', CLAVE), 400, MSG.dominio);
    expect(cuentas()).toEqual([]);
  });

  test('REG-03 · Subdominio no permitido: ana@sub.facultad.example se rechaza (solo el dominio exacto)', async () => {
    rechazado(await registrar('ana@sub.facultad.example', CLAVE), 400, MSG.dominio);
    expect(cuentas()).toEqual([]);
  });

  test('REG-04 · Dominio extendido no permitido: ana@facultad.example.com se rechaza (solo el dominio exacto)', async () => {
    rechazado(await registrar('ana@facultad.example.com', CLAVE), 400, MSG.dominio);
    expect(cuentas()).toEqual([]);
  });

  test('REG-05 · Mail ya registrado: un segundo registro con ana@facultad.example se rechaza como duplicado', async () => {
    creado(await registrar('ana@facultad.example', CLAVE), 'ana@facultad.example');
    rechazado(await registrar('ana@facultad.example', 'otra-clave-1'), 409, MSG.duplicado);
    expect(cuentas()).toHaveLength(1);
  });

  test('REG-06 · Duplicado con otras mayúsculas: Ana@Facultad.Example se rechaza si existe ana@facultad.example', async () => {
    creado(await registrar('ana@facultad.example', CLAVE), 'ana@facultad.example');
    rechazado(await registrar('Ana@Facultad.Example', 'otra-clave-1'), 409, MSG.duplicado);
    expect(cuentas()).toHaveLength(1);
  });

  test('REG-07 · Contraseña corta: 7 caracteres se rechaza (mínimo 8)', async () => {
    rechazado(await registrar('ana@facultad.example', 'clave12'), 400, MSG.corta);
    expect(cuentas()).toEqual([]);
  });

  test('REG-08 · Contraseña demasiado larga: 129 caracteres se rechaza (máximo 128); 128 se acepta', async () => {
    rechazado(await registrar('larga@facultad.example', 'a'.repeat(129)), 400, MSG.larga);
    expect(cuentas()).toEqual([]);
    creado(await registrar('justa@facultad.example', 'a'.repeat(128)), 'justa@facultad.example');
    expect(cuentas().map((c) => c.email)).toEqual(['justa@facultad.example']);
  });

  test('REG-09 · No ASCII antes del @: josé@facultad.example se rechaza; solo [A-Za-z0-9._%+-] de 1 a 64', async () => {
    rechazado(await registrar('josé@facultad.example', CLAVE), 400, MSG.dominio);
    rechazado(await registrar(`${'a'.repeat(65)}@facultad.example`, CLAVE), 400, MSG.dominio);
    expect(cuentas()).toEqual([]);
    // Bordes que sí valen: 64 caracteres y los símbolos permitidos.
    creado(await registrar(`${'a'.repeat(64)}@facultad.example`, CLAVE), `${'a'.repeat(64)}@facultad.example`);
    creado(await registrar('a.b_c%d+e-f@facultad.example', CLAVE), 'a.b_c%d+e-f@facultad.example');
    expect(cuentas()).toHaveLength(2);
  });

  test('REG-10 · Invariante de rol: el registro nunca crea un Administrador, aunque el pedido lo pida', async () => {
    creado(await registrar('root@facultad.example', CLAVE, { role: 'administrador' }), 'root@facultad.example');
    expect(cuentas()).toEqual([{ email: 'root@facultad.example', role: 'estudiante' }]);
  });
});
