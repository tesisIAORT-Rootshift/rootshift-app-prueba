// Arranca la app real (`node src/server.js`, lo mismo que `npm start`) en un puerto libre y con una base
// SQLite nueva en un directorio temporal. Las evals hablan con ella solo por HTTP; la base se lee (solo
// lectura) para saber la verdad de los datos (qué salas están activas, qué cuentas existen).
// `startApp({ env })` agrega variables de entorno a la app (p. ej. ADMIN_EMAIL / ADMIN_PASSWORD de 03-us-login-logout);
// una variable con valor `undefined` se quita del entorno. Sin argumentos se comporta igual que antes.
// `stopAndReadDb()` (03-us-login-logout, LOG-08) para la app, espera a que el proceso termine y devuelve los bytes crudos
// de la base completa: el archivo SQLite más sus archivos `-wal` y `-journal` si quedaron (así no importa si la app usa WAL
// ni si alcanzó a hacer checkpoint). Lectura de bytes, sin abrir la base ni fijar el nombre de ninguna tabla.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// La app bajo prueba. Con el runner fijo del GT (run-eval.mjs) las evals corren desde una copia fija fuera del repo
// y EVAL_APP_ROOT apunta a la raíz del repo de la app; con `npm run test:evals` es la raíz de este mismo repo.
const ROOT = process.env.EVAL_APP_ROOT ? path.resolve(process.env.EVAL_APP_ROOT) : path.resolve(__dirname, '..', '..');

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

export async function startApp({ env: extraEnv = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reservas-eval-'));
  const dbFile = path.join(dir, 'app.sqlite');
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'src', 'server.js')], {
    cwd: ROOT,
    env: Object.fromEntries(Object.entries({ ...process.env, ...extraEnv, PORT: String(port), DB_FILE: dbFile }).filter(([, v]) => v !== undefined)),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;

  const deadline = Date.now() + 10_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`la app terminó al arrancar (exit ${child.exitCode}):\n${log}`);
    try {
      await fetch(`${base}/`);
      break;
    } catch {
      if (Date.now() > deadline) { child.kill(); throw new Error(`la app no respondió en 10 s:\n${log}`); }
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  const query = (sql, ...params) => {
    const db = new DatabaseSync(dbFile, { readOnly: true });
    try { return db.prepare(sql).all(...params); } finally { db.close(); }
  };

  const stop = () =>
    new Promise((resolve) => {
      const done = () => { fs.rmSync(dir, { recursive: true, force: true }); resolve(); };
      if (child.exitCode !== null || child.signalCode !== null) return done();
      child.once('exit', done);
      child.kill();
    });

  const stopAndReadDb = () =>
    new Promise((resolve) => {
      const read = () => {
        const parts = [dbFile, `${dbFile}-wal`, `${dbFile}-journal`].filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f));
        fs.rmSync(dir, { recursive: true, force: true });
        resolve(Buffer.concat(parts));
      };
      if (child.exitCode !== null || child.signalCode !== null) return read();
      child.once('exit', read);
      child.kill();
    });

  return { base, query, stop, stopAndReadDb };
}
