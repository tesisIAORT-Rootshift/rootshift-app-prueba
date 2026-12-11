import { test, beforeAll as before, afterAll as after } from 'vitest';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { seedAdmin } from '../src/admin.js';

let server, port, db, studentCookie;
const PW = 'clave-segura';

// Raw request so the client does not normalise the path before it reaches the server.
const raw = (path, cookie, method = 'GET') =>
  new Promise((resolve, reject) => {
    http
      .request({ method, host: '127.0.0.1', port, path, headers: cookie ? { cookie } : {} }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      })
      .on('error', reject)
      .end();
  });

before(async () => {
  db = openDb(':memory:');
  server = createApp(db, { rateLimit: { max: 10_000 } }).listen(0);
  await new Promise((r) => server.once('listening', r));
  port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const json = { 'Content-Type': 'application/json' };
  const body = JSON.stringify({ email: 'est@facultad.example', password: PW });
  await fetch(`${base}/api/registro`, { method: 'POST', headers: json, body });
  const res = await fetch(`${base}/api/login`, { method: 'POST', headers: json, body });
  studentCookie = res.headers.get('set-cookie').split(';')[0];
});
after(() => server.close());

const ADMIN_SPELLINGS = ['/%61dmin.html', '/./admin.html', '//admin.html', '/ADMIN.HTML', '/admin.html/', '/%5Cadmin.html', '/\\admin.html'];

for (const p of ADMIN_SPELLINGS) {
  test(`estudiante no ve admin en ${p}`, async () => {
    const res = await raw(p, studentCookie);
    assert.notEqual(res.status, 200);
    assert.ok(!res.body.includes('<h1>Administración</h1>'));
  });
  test(`anónimo en ${p} no obtiene admin`, async () => {
    const res = await raw(p);
    assert.notEqual(res.status, 200);
    assert.ok(!res.body.includes('<h1>Administración</h1>'));
  });
}

test('estudiante en /%61dmin.html recibe 403', async () => {
  assert.equal((await raw('/%61dmin.html', studentCookie)).status, 403);
});

test('anónimo en /%61dmin.html y /ADMIN.HTML redirige al login', async () => {
  for (const p of ['/%61dmin.html', '/ADMIN.HTML']) {
    const res = await raw(p);
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/login.html');
  }
});

test('escapes mal formados sin sesión redirigen al login', async () => {
  for (const p of ['/%E0%A4%A', '/%zz.html']) {
    const res = await raw(p);
    assert.equal(res.status, 302, p);
    assert.equal(res.headers.location, '/login.html', p);
  }
});

test('escapes mal formados con sesión de estudiante no dan 200 ni admin', async () => {
  for (const p of ['/%E0%A4%A', '/%zz.html']) {
    const res = await raw(p, studentCookie);
    assert.notEqual(res.status, 200, p);
    assert.ok(!res.body.includes('<h1>Administración</h1>'), p);
  }
});

test('HEAD /admin.html: sin cookie redirige al login, estudiante recibe 403', async () => {
  const anon = await raw('/admin.html', undefined, 'HEAD');
  assert.equal(anon.status, 302);
  assert.equal(anon.headers.location, '/login.html');
  assert.equal((await raw('/admin.html', studentCookie, 'HEAD')).status, 403);
});

test('páginas protegidas salen con Cache-Control: no-store', async () => {
  assert.equal((await raw('/salas.html')).headers['cache-control'], 'no-store');
  assert.equal((await raw('/salas.html', studentCookie)).headers['cache-control'], 'no-store');
  assert.equal((await raw('/admin.html', studentCookie)).headers['cache-control'], 'no-store');
});

test('seedAdmin dos veces o con mail ya registrado no cambia rol ni hash ni filas', async () => {
  const d = openDb(':memory:');
  await seedAdmin(d, 'Root@Facultad.example', 'primera');
  const first = d.prepare('SELECT * FROM users').all();
  assert.equal(first.length, 1);
  assert.equal(first[0].role, 'administrador');
  await seedAdmin(d, 'root@facultad.example', 'otra-clave');
  assert.deepEqual(d.prepare('SELECT * FROM users').all(), first);

  d.prepare("INSERT INTO users (email, password_hash, role) VALUES ('pre@facultad.example', 'scrypt$aa$bb', 'estudiante')").run();
  await seedAdmin(d, 'PRE@facultad.example', 'x-clave-larga');
  const pre = d.prepare("SELECT role, password_hash FROM users WHERE email = 'pre@facultad.example'").get();
  assert.deepEqual({ ...pre }, { role: 'estudiante', password_hash: 'scrypt$aa$bb' });
  assert.equal(d.prepare('SELECT COUNT(*) AS n FROM users').get().n, 2);
});
