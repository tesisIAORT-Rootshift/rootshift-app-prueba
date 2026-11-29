const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

let server, base, db;

before(async () => {
  db = openDb(':memory:');
  server = createApp(db).listen(0);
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
