const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

let server, base, db;

before(async () => {
  db = openDb(':memory:');
  server = createApp(db, { rateLimit: { max: 10_000 } }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (body, raw) =>
  fetch(`${base}/api/registro`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: raw ?? JSON.stringify(body),
  });
const count = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
const PW = 'clave-segura';

test('registro exitoso crea cuenta Estudiante', async () => {
  const res = await post({ email: 'ana@facultad.example', password: PW });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.email, 'ana@facultad.example');
  assert.equal(body.role, 'estudiante');
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(body.id);
  assert.equal(row.role, 'estudiante');
  assert.notEqual(row.password_hash, PW);
  assert.ok(!row.password_hash.includes(PW));
});

test('contraseña de exactamente 8 caracteres se acepta', async () => {
  const res = await post({ email: 'ocho@facultad.example', password: '12345678' });
  assert.equal(res.status, 201);
});

test('dominio no permitido se rechaza con mensaje de dominio', async () => {
  const before = count();
  const res = await post({ email: 'ana@gmail.com', password: PW });
  assert.equal(res.status, 400);
  assert.match((await res.json()).message, /@facultad\.example/);
  assert.equal(count(), before);
});

for (const email of [
  'ana@sub.facultad.example',
  'ana@facultad.example.com',
  'a@b@facultad.example',
  'ana@facultad.example ',
  ' ana@facultad.example',
  '@facultad.example',
  'ana@facultad.example\n@gmail.com',
]) {
  test(`dominio inexacto rechazado: ${JSON.stringify(email)}`, async () => {
    const before = count();
    const res = await post({ email, password: PW });
    assert.equal(res.status, 400);
    assert.match((await res.json()).message, /@facultad\.example/);
    assert.equal(count(), before);
  });
}

test('mail ya registrado se rechaza como duplicado', async () => {
  await post({ email: 'dup@facultad.example', password: PW });
  const res = await post({ email: 'dup@facultad.example', password: PW });
  assert.equal(res.status, 409);
  assert.match((await res.json()).message, /ya está registrado/);
});

test('mail duplicado con otras mayúsculas se rechaza', async () => {
  await post({ email: 'maria@facultad.example', password: PW });
  const before = count();
  const res = await post({ email: 'Maria@Facultad.Example', password: PW });
  assert.equal(res.status, 409);
  assert.match((await res.json()).message, /ya está registrado/);
  assert.equal(count(), before);
});

test('mail nuevo con mayúsculas se guarda en minúsculas', async () => {
  const res = await post({ email: 'Luis@Facultad.Example', password: PW });
  assert.equal(res.status, 201);
  assert.equal((await res.json()).email, 'luis@facultad.example');
});

test('contraseña de 7 caracteres se rechaza por largo mínimo', async () => {
  const before = count();
  const res = await post({ email: 'corta@facultad.example', password: '1234567' });
  assert.equal(res.status, 400);
  assert.match((await res.json()).message, /al menos 8 caracteres/);
  assert.equal(count(), before);
});

test('campo role en el cuerpo se ignora: siempre Estudiante', async () => {
  const res = await post({ email: 'root@facultad.example', password: PW, role: 'administrador' });
  assert.equal(res.status, 201);
  assert.equal((await res.json()).role, 'estudiante');
  assert.equal(db.prepare('SELECT role FROM users WHERE email = ?').get('root@facultad.example').role, 'estudiante');
});

test('cuerpo inválido o con tipos incorrectos falla cerrado', async () => {
  const before = count();
  assert.equal((await post(null, '{not json')).status, 400);
  assert.equal((await post({ email: ['ana@facultad.example'], password: PW })).status, 400);
  assert.equal((await post({ email: 'x@facultad.example', password: 12345678 })).status, 400);
  assert.equal((await post({})).status, 400);
  assert.equal(count(), before);
});

test('contraseña de 129 caracteres se rechaza y no crea cuenta', async () => {
  const before = count();
  const res = await post({ email: 'larga@facultad.example', password: 'a'.repeat(129) });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.match(body.message, /no puede superar/);
  assert.equal(body.field, 'password');
  assert.equal(count(), before);
});

test('contraseña de 128 caracteres se acepta', async () => {
  const res = await post({ email: 'max@facultad.example', password: 'a'.repeat(128) });
  assert.equal(res.status, 201);
});

test('el largo de la contraseña cuenta caracteres, no unidades UTF-16', async () => {
  assert.equal((await post({ email: 'emoji8@facultad.example', password: '😀'.repeat(8) })).status, 201);
  const before = count();
  assert.equal((await post({ email: 'emoji7@facultad.example', password: '😀'.repeat(7) })).status, 400);
  assert.equal(count(), before);
});

test('cuerpo de más de 10kb se rechaza y no crea cuenta', async () => {
  const before = count();
  const res = await post({ email: 'grande@facultad.example', password: 'a'.repeat(11 * 1024) });
  assert.equal(res.status, 413);
  assert.equal((await res.json()).field, null);
  assert.equal(count(), before);
});

for (const [name, email] of [
  ['local de más de 64', `${'a'.repeat(65)}@facultad.example`],
  ['script', '<script>@facultad.example'],
  ['coma', 'a,b@facultad.example'],
  ['control', 'a\u0007b@facultad.example'],
]) {
  test(`mail con local part inválida rechazado: ${name}`, async () => {
    const before = count();
    const res = await post({ email, password: PW });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).field, 'email');
    assert.equal(count(), before);
  });
}

test('local part de 64 caracteres y símbolos permitidos se aceptan', async () => {
  assert.equal((await post({ email: `${'a'.repeat(64)}@facultad.example`, password: PW })).status, 201);
  assert.equal((await post({ email: 'a.b_c%d+e-f@facultad.example', password: PW })).status, 201);
});

test('errores de campo indican el campo; el duplicado indica email', async () => {
  const pw = await (await post({ email: 'campo@facultad.example', password: '1' })).json();
  assert.equal(pw.field, 'password');
  const em = await (await post({ email: 'x@gmail.com', password: PW })).json();
  assert.equal(em.field, 'email');
  await post({ email: 'campo2@facultad.example', password: PW });
  const dup = await (await post({ email: 'campo2@facultad.example', password: PW })).json();
  assert.equal(dup.field, 'email');
});

test('el limitador responde 429 en español tras superar el máximo por IP', async () => {
  const limited = createApp(openDb(':memory:'), { rateLimit: { max: 2, windowMs: 60_000 } }).listen(0);
  await new Promise((r) => limited.once('listening', r));
  try {
    const url = `http://127.0.0.1:${limited.address().port}/api/registro`;
    const send = () =>
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'x@gmail.com', password: PW }),
      });
    assert.equal((await send()).status, 400);
    assert.equal((await send()).status, 400);
    const res = await send();
    assert.equal(res.status, 429);
    assert.ok(Number(res.headers.get('retry-after')) > 0);
    const body = await res.json();
    assert.equal(body.field, null);
    assert.match(body.message, /Demasiados intentos/);
  } finally {
    limited.close();
  }
});

test('error inesperado devuelve JSON genérico sin campo de mail', async () => {
  const broken = { prepare: () => ({ run() { throw new Error('boom secret'); } }) };
  const s = createApp(broken, { rateLimit: { max: 10_000 } }).listen(0);
  await new Promise((r) => s.once('listening', r));
  try {
    const res = await fetch(`http://127.0.0.1:${s.address().port}/api/registro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ok@facultad.example', password: PW }),
    });
    assert.equal(res.status, 500);
    const body = await res.json();
    assert.equal(body.error, 'server_error');
    assert.equal(body.field, null);
    assert.ok(!JSON.stringify(body).includes('boom'));
  } finally {
    s.close();
  }
});

// Stub db: the insert throws the given error, to exercise each conjunct of the duplicate check.
async function postWithInsertError(err) {
  const stub = { prepare: () => ({ run() { throw err; } }) };
  const s = createApp(stub, { rateLimit: { max: 10_000 } }).listen(0);
  await new Promise((r) => s.once('listening', r));
  try {
    return await fetch(`http://127.0.0.1:${s.address().port}/api/registro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ok@facultad.example', password: PW }),
    });
  } finally {
    s.close();
  }
}

test('error de otro código con mensaje de users.email no es duplicado (500)', async () => {
  const err = Object.assign(new Error('UNIQUE constraint failed: users.email'), { errcode: 1555 });
  assert.equal((await postWithInsertError(err)).status, 500);
});

test('violación única (2067) sobre otra columna no es duplicado (500)', async () => {
  const err = Object.assign(new Error('UNIQUE constraint failed: users.other'), { errcode: 2067 });
  assert.equal((await postWithInsertError(err)).status, 500);
});

test('violación única (2067) sobre users.email es duplicado (409)', async () => {
  const err = Object.assign(new Error('UNIQUE constraint failed: users.email'), { errcode: 2067 });
  assert.equal((await postWithInsertError(err)).status, 409);
});

// Unit tests of the limiter with injected req/res (no sockets needed).
function hit(mw, ip) {
  const out = { status: null, headers: {}, nexted: false };
  const res = {
    set: (k, v) => { out.headers[k] = v; },
    status(c) { out.status = c; return this; },
    json() { return this; },
  };
  mw({ ip }, res, () => { out.nexted = true; });
  return out;
}

test('limitador: por defecto 20 intentos por 60 s', () => {
  const { rateLimit, DEFAULTS } = require('../src/rate-limit');
  assert.deepEqual(DEFAULTS, { max: 20, windowMs: 60_000 });
  const mw = rateLimit();
  for (let i = 0; i < 20; i++) assert.ok(hit(mw, '1.1.1.1').nexted);
  const blocked = hit(mw, '1.1.1.1');
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers['Retry-After']) >= 1 && Number(blocked.headers['Retry-After']) <= 60);
});

test('limitador: IPs distintas no comparten cupo', () => {
  const { rateLimit } = require('../src/rate-limit');
  const mw = rateLimit({ max: 1, windowMs: 60_000 });
  assert.ok(hit(mw, '1.1.1.1').nexted);
  assert.equal(hit(mw, '1.1.1.1').status, 429);
  assert.ok(hit(mw, '2.2.2.2').nexted);
});

test('limitador: pasada la ventana vuelve a aceptar', async () => {
  const { rateLimit } = require('../src/rate-limit');
  const mw = rateLimit({ max: 1, windowMs: 50 });
  assert.ok(hit(mw, '1.1.1.1').nexted);
  const blocked = hit(mw, '1.1.1.1');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers['Retry-After'], '1');
  await new Promise((r) => setTimeout(r, 70));
  assert.ok(hit(mw, '1.1.1.1').nexted);
});
