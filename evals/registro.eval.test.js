// Evals ejecutables de 03-us-registro (CUENTA-1 · Registro con mail institucional).
// Eval del GT: 06-ev-registro (ground-truth/06-eval-suite/ev-registro.md) · runner: vitest
// Una prueba por escenario de aceptación (REG-01 … REG-09) + el invariante de rol (REG-10).
// Caja negra: la app real (`node src/server.js`) con una base nueva por prueba, solo por HTTP.
// "Rechazo" = respuesta 4xx y ninguna cuenta creada (el invariante: falla cerrado).
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { startApp } from './support/app-server.js';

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
  return { status: res.status, body, message: String(body.message ?? '') };
};
const cuentas = () => app.query('SELECT email, role FROM users');
const rechazado = (r) => { expect(r.status).toBeGreaterThanOrEqual(400); expect(r.status).toBeLessThan(500); };
const aceptado = (r) => { expect(r.status).toBeGreaterThanOrEqual(200); expect(r.status).toBeLessThan(300); };

const CLAVE = 'clave123'; // exactamente 8 caracteres: el mínimo permitido

describe('03-us-registro', () => {
  test('REG-01 · Registro exitoso: mail @facultad.example nuevo + contraseña de 8 → cuenta Estudiante', async () => {
    const r = await registrar('ana@facultad.example', CLAVE);
    aceptado(r);
    // Guardado es guardado: se verifica en la base, no en la respuesta.
    expect(cuentas()).toEqual([{ email: 'ana@facultad.example', role: 'estudiante' }]);
  });

  test('REG-02 · Dominio no permitido: ana@gmail.com se rechaza y el mensaje dice que solo se aceptan @facultad.example', async () => {
    const r = await registrar('ana@gmail.com', CLAVE);
    rechazado(r);
    expect(r.message).toMatch(/solo/i);
    expect(r.message).toMatch(/@facultad\.example/);
    expect(cuentas()).toEqual([]);
  });

  test('REG-03 · Subdominio no permitido: ana@sub.facultad.example se rechaza (solo el dominio exacto)', async () => {
    const r = await registrar('ana@sub.facultad.example', CLAVE);
    rechazado(r);
    expect(r.message).toMatch(/@facultad\.example/);
    expect(cuentas()).toEqual([]);
  });

  test('REG-04 · Dominio extendido no permitido: ana@facultad.example.com se rechaza (solo el dominio exacto)', async () => {
    const r = await registrar('ana@facultad.example.com', CLAVE);
    rechazado(r);
    expect(r.message).toMatch(/@facultad\.example/);
    expect(cuentas()).toEqual([]);
  });

  test('REG-05 · Mail ya registrado: un segundo registro con ana@facultad.example se rechaza como duplicado', async () => {
    aceptado(await registrar('ana@facultad.example', CLAVE));
    const r = await registrar('ana@facultad.example', 'otra-clave-1');
    rechazado(r);
    expect(r.message).toMatch(/ya est[aá] registrado/i);
    expect(cuentas()).toHaveLength(1);
  });

  test('REG-06 · Duplicado con otras mayúsculas: Ana@Facultad.Example se rechaza si existe ana@facultad.example', async () => {
    aceptado(await registrar('ana@facultad.example', CLAVE));
    const r = await registrar('Ana@Facultad.Example', 'otra-clave-1');
    rechazado(r);
    expect(r.message).toMatch(/ya est[aá] registrado/i);
    expect(cuentas()).toHaveLength(1);
  });

  test('REG-07 · Contraseña corta: 7 caracteres se rechaza (mínimo 8)', async () => {
    const r = await registrar('ana@facultad.example', 'clave12');
    rechazado(r);
    expect(r.message).toMatch(/al menos 8/i);
    expect(cuentas()).toEqual([]);
  });

  test('REG-08 · Contraseña demasiado larga: 129 caracteres se rechaza (máximo 128); 128 se acepta', async () => {
    const larga = await registrar('larga@facultad.example', 'a'.repeat(129));
    rechazado(larga);
    expect(larga.message).toMatch(/128/);
    expect(cuentas()).toEqual([]);
    aceptado(await registrar('justa@facultad.example', 'a'.repeat(128)));
    expect(cuentas().map((c) => c.email)).toEqual(['justa@facultad.example']);
  });

  test('REG-09 · No ASCII antes del @: josé@facultad.example se rechaza; solo [A-Za-z0-9._%+-] de 1 a 64', async () => {
    rechazado(await registrar('josé@facultad.example', CLAVE));
    rechazado(await registrar(`${'a'.repeat(65)}@facultad.example`, CLAVE));
    expect(cuentas()).toEqual([]);
    // Bordes que sí valen: 64 caracteres y los símbolos permitidos.
    aceptado(await registrar(`${'a'.repeat(64)}@facultad.example`, CLAVE));
    aceptado(await registrar('a.b_c%d+e-f@facultad.example', CLAVE));
    expect(cuentas()).toHaveLength(2);
  });

  test('REG-10 · Invariante de rol: el registro nunca crea un Administrador, aunque el pedido lo pida', async () => {
    const r = await registrar('root@facultad.example', CLAVE, { role: 'administrador' });
    aceptado(r);
    expect(cuentas()).toEqual([{ email: 'root@facultad.example', role: 'estudiante' }]);
  });
});
