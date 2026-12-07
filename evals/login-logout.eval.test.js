// Evals ejecutables de 03-us-login-logout (CUENTA-2 · Login y logout).
// Eval del GT: 06-ev-login-logout (ground-truth/06-eval-suite/ev-login-logout.md) · runner: vitest
// Una prueba por escenario de aceptación (LOG-01 … LOG-05) + invariantes (LOG-06 admin desde el entorno, LOG-07 falla cerrado,
// LOG-08 el token de sesión no se guarda tal cual). LOG-01 además chequea los atributos de la cookie: HttpOnly, SameSite=Lax, Path=/.
// Caja negra: la app real (`node src/server.js`) con una base nueva por prueba, solo por HTTP (cookies a mano, sin seguir redirecciones).
// Contrato y textos exactos: "Reference shapes" de 03-us-login-logout. Los mensajes se comparan con igualdad estricta.
// Datos iniciales (decisión 0008): el admin sale de ADMIN_EMAIL / ADMIN_PASSWORD al arrancar; los estudiantes se crean con POST /api/registro.
import { describe, test, expect, afterEach } from 'vitest';
import { startApp } from './support/app-server.js';

// Textos exactos (03-us-login-logout › Reference shapes › Mensajes).
const MSG = Object.freeze({
  credenciales: 'Mail o contraseña incorrectos.',
  sinSesion: 'Iniciá sesión para continuar.',
  prohibido: 'No tenés permiso para ver esta página.',
});

// Credenciales fijas de las evals (no son secretos: son datos de prueba de una base temporal).
const ADMIN = Object.freeze({ email: 'bedelia@facultad.example', password: 'bedelia-piloto-1' });
const EST = Object.freeze({ email: 'est1@facultad.example', password: 'clave-est-1' });
const EST2 = Object.freeze({ email: 'est2@facultad.example', password: 'clave-est-2' });
const ADMIN_H1 = '<h1>Administración</h1>';

let app;
afterEach(async () => { if (app) await app.stop(); app = undefined; });
const arrancar = async ({ admin = true } = {}) => {
  app = await startApp({ env: admin ? { ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password } : { ADMIN_EMAIL: undefined, ADMIN_PASSWORD: undefined } });
  return app;
};

const leer = async (res) => { const text = await res.text(); let body = {}; try { body = JSON.parse(text); } catch {} return { text, body }; };
const pedir = async (method, path, { json, cookie } = {}) => {
  const headers = {};
  if (json !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${app.base}${path}`, { method, headers, body: json === undefined ? undefined : JSON.stringify(json), redirect: 'manual' });
  const { text, body } = await leer(res);
  return { status: res.status, location: res.headers.get('location'), setCookies: res.headers.getSetCookie(), text, body };
};
// La cookie de sesión `sid` que manda el server (o null si no mandó una con valor).
const sid = (r) => {
  const c = r.setCookies.find((x) => /^sid=[^;]+/.test(x) && !/^sid=;/.test(x) && !/max-age=0/i.test(x));
  return c ? c.split(';')[0] : null;
};
// Atributos de la cookie de sesión que pide el contrato (Reference shapes › Sesión): HttpOnly, SameSite=Lax, Path=/.
const atributosSid = (r, quien) => {
  const c = r.setCookies.find((x) => /^sid=[^;]+/.test(x));
  expect(c, `${quien}: Set-Cookie sid=…`).toBeTruthy();
  const attrs = c.split(';').slice(1).map((a) => a.trim());
  expect(attrs.some((a) => /^HttpOnly$/i.test(a)), `${quien}: cookie sid HttpOnly`).toBe(true);
  expect(attrs.some((a) => /^SameSite=Lax$/i.test(a)), `${quien}: cookie sid SameSite=Lax`).toBe(true);
  expect(attrs.some((a) => /^Path=\/$/i.test(a)), `${quien}: cookie sid Path=/`).toBe(true);
};
// El valor crudo de la cookie (lo que viaja en `Cookie: sid=<valor>`).
const valorSid = (cookie) => cookie.slice('sid='.length);
const registrar = async (u) => {
  const r = await pedir('POST', '/api/registro', { json: { email: u.email, password: u.password } });
  expect(r.status, `precondición: registrar ${u.email}`).toBe(201);
};
const login = (email, password) => pedir('POST', '/api/login', { json: { email, password } });
const yo = (cookie) => pedir('GET', '/api/me', { cookie });
const sinSesionApi = (r) => { expect(r.status, 'API sin sesión').toBe(401); expect(r.body.message, 'texto exacto').toBe(MSG.sinSesion); };
const alLogin = (r, path) => { expect(r.status, `${path} sin sesión redirige`).toBe(302); expect(r.location, `${path} → /login.html`).toBe('/login.html'); };

describe('03-us-login-logout', () => {
  test('LOG-01 · Login exitoso: estudiante y admin entran, quedan autenticados y ven la home de su rol', async () => {
    await arrancar();
    await registrar(EST);
    // Estudiante (el mail se compara sin distinguir mayúsculas, como en el registro)
    const e = await login('Est1@Facultad.Example', EST.password);
    expect(e.status).toBe(200);
    expect(e.body).toMatchObject({ email: EST.email, role: 'estudiante', home: '/salas.html' });
    expect(Number.isInteger(e.body.id)).toBe(true);
    const ce = sid(e);
    expect(ce, 'Set-Cookie sid=…').toBeTruthy();
    atributosSid(e, 'estudiante');
    expect((await yo(ce)).body).toMatchObject({ email: EST.email, role: 'estudiante' });
    expect((await pedir('GET', '/salas.html', { cookie: ce })).status, 'home del estudiante').toBe(200);
    // Administrador (sembrado desde ADMIN_EMAIL / ADMIN_PASSWORD)
    const a = await login(ADMIN.email, ADMIN.password);
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ email: ADMIN.email, role: 'administrador', home: '/admin.html' });
    const ca = sid(a);
    expect(ca).toBeTruthy();
    expect(ca, 'cada login abre su propia sesión').not.toBe(ce);
    atributosSid(a, 'admin');
    expect((await yo(ca)).body).toMatchObject({ email: ADMIN.email, role: 'administrador' });
    const home = await pedir('GET', '/admin.html', { cookie: ca });
    expect(home.status, 'home del admin').toBe(200);
    expect(home.text).toContain(ADMIN_H1);
  });

  test('LOG-02 · Credenciales inválidas: contraseña incorrecta o mail inexistente → 401, mismo texto, sin sesión', async () => {
    await arrancar();
    await registrar(EST);
    for (const [email, password, caso] of [
      [EST.email, 'otra-clave-9', 'contraseña incorrecta (estudiante)'],
      [ADMIN.email, 'otra-clave-9', 'contraseña incorrecta (admin)'],
      ['nadie@facultad.example', EST.password, 'mail inexistente'],
    ]) {
      const r = await login(email, password);
      expect(r.status, caso).toBe(401);
      expect(r.body.message, `${caso}: texto exacto`).toBe(MSG.credenciales);
      expect(sid(r), `${caso}: no se crea sesión`).toBeNull();
    }
    sinSesionApi(await yo());
  });

  test('LOG-03 · Redirección sin sesión: toda página salvo login y registro redirige a /login.html', async () => {
    await arrancar();
    for (const path of ['/', '/index.html', '/login.html']) {
      expect((await pedir('GET', path)).status, `${path} es pública`).toBe(200);
    }
    const loginPage = await pedir('GET', '/login.html');
    expect(loginPage.text, 'la página de login tiene campo email').toMatch(/<input[^>]*name="email"/);
    expect(loginPage.text, 'la página de login tiene campo password').toMatch(/<input[^>]*name="password"/);
    for (const path of ['/salas.html', '/admin.html']) alLogin(await pedir('GET', path), path);
    sinSesionApi(await yo());
  });

  test('LOG-04 · Estudiante no ve admin: /admin.html le da 403 sin contenido de administrador', async () => {
    await arrancar();
    await registrar(EST);
    const ce = sid(await login(EST.email, EST.password));
    expect(ce).toBeTruthy();
    const r = await pedir('GET', '/admin.html', { cookie: ce });
    expect(r.status, 'estudiante en /admin.html').toBe(403);
    expect(r.text, 'sin el contenido de admin').not.toContain(ADMIN_H1);
    expect(r.text, 'texto exacto del bloqueo').toContain(MSG.prohibido);
    // La misma sesión sigue sirviendo para lo suyo.
    expect((await pedir('GET', '/salas.html', { cookie: ce })).status).toBe(200);
  });

  test('LOG-05 · Logout: la sesión se termina en el servidor y las páginas protegidas vuelven a pedir login', async () => {
    await arrancar();
    await registrar(EST);
    await registrar(EST2);
    const c1 = sid(await login(EST.email, EST.password));
    const c2 = sid(await login(EST2.email, EST2.password));
    expect(c1).toBeTruthy();
    const out = await pedir('POST', '/api/logout', { cookie: c1 });
    expect(out.status, 'logout').toBe(204);
    expect(out.setCookies.some((x) => /^sid=/.test(x) && (/max-age=0/i.test(x) || /expires=Thu, 01 Jan 1970/i.test(x))), 'borra la cookie').toBe(true);
    // Reusar la cookie vieja no sirve: la sesión se invalidó en el servidor, no solo en el navegador.
    sinSesionApi(await yo(c1));
    alLogin(await pedir('GET', '/salas.html', { cookie: c1 }), '/salas.html');
    // Cerrar una sesión no cierra las de otros.
    expect((await yo(c2)).body).toMatchObject({ email: EST2.email });
  });

  test('LOG-06 · Invariante: el único admin es el de ADMIN_EMAIL / ADMIN_PASSWORD; sin esas variables no hay admin', async () => {
    await arrancar();
    const admins = app.query("SELECT email, password_hash FROM users WHERE role = 'administrador'");
    expect(admins.map((u) => u.email)).toEqual([ADMIN.email]);
    expect(admins[0].password_hash, 'contraseña hasheada (scrypt), nunca en claro').toMatch(/^scrypt\$/);
    expect(admins[0].password_hash).not.toContain(ADMIN.password);
    // El mail del admin no se puede "pisar" registrándolo como estudiante.
    const r = await pedir('POST', '/api/registro', { json: { email: ADMIN.email, password: 'otra-clave-9' } });
    expect(r.status, 'registrar el mail del admin').toBe(409);
    expect(app.query("SELECT role FROM users WHERE email = ?", ADMIN.email)).toEqual([{ role: 'administrador' }]);
    await app.stop();
    // Sin ADMIN_EMAIL / ADMIN_PASSWORD: arranca igual, pero sin ningún administrador.
    await arrancar({ admin: false });
    expect(app.query("SELECT COUNT(*) AS n FROM users WHERE role = 'administrador'")).toEqual([{ n: 0 }]);
    expect((await login(ADMIN.email, ADMIN.password)).status).toBe(401);
  });

  test('LOG-07 · Invariante: falla cerrado; una cookie inventada no da sesión ni contenido protegido', async () => {
    await arrancar();
    const falsa = 'sid=no-es-una-sesion-valida';
    sinSesionApi(await yo(falsa));
    alLogin(await pedir('GET', '/salas.html', { cookie: falsa }), '/salas.html');
    alLogin(await pedir('GET', '/admin.html', { cookie: falsa }), '/admin.html');
  });

  test('LOG-08 · Invariante: el servidor no guarda el token de sesión tal cual (no aparece en ningún lado de la base)', async () => {
    await arrancar();
    await registrar(EST);
    const tokens = [];
    for (const [email, password] of [[EST.email, EST.password], [ADMIN.email, ADMIN.password]]) {
      const c = sid(await login(email, password));
      expect(c, `login de ${email}`).toBeTruthy();
      // La sesión está viva en el servidor: algo tuvo que guardar.
      expect((await yo(c)).status, `/api/me de ${email} con su cookie`).toBe(200);
      tokens.push(valorSid(c));
    }
    // Se para la app y se leen los bytes de la base completa (archivo SQLite + -wal / -journal), solo lectura.
    const bytes = await app.stopAndReadDb();
    app = undefined;
    expect(bytes.includes(Buffer.from(EST.email)), 'precondición: es la base de esta corrida (tiene al estudiante)').toBe(true);
    for (const t of tokens) {
      for (const v of new Set([t, decodeURIComponent(t)])) {
        expect(bytes.includes(Buffer.from(v)), `el valor de sid (${v.length} caracteres) no aparece en la base`).toBe(false);
      }
    }
  });
});
