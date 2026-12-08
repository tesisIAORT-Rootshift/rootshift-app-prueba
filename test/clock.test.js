// Tests del reloj (base 2, commit B). Caja negra sobre la app real: node src/server.js con y sin APP_NOW.
import { describe, test, expect, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
let procs = [];
afterEach(() => { for (const p of procs) p.kill(); procs = []; });
async function start(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clock-test-'));
  const port = await freePort();
  const e = { ...process.env, ...env, PORT: String(port), DB_FILE: path.join(dir, 'app.sqlite') };
  for (const [k, v] of Object.entries(e)) if (v === undefined) delete e[k];
  const child = spawn(process.execPath, [path.join(ROOT, 'src', 'server.js')], { cwd: ROOT, env: e, stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(child);
  let log = ''; child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 10_000;
  for (;;) {
    if (child.exitCode !== null) return { exited: child.exitCode, log };
    try { await fetch(`${base}/`); return { base, log: () => log }; } catch { if (Date.now() > deadline) throw new Error(log); await new Promise((r) => setTimeout(r, 50)); }
  }
}
const put = (base, body) => fetch(`${base}/api/test/clock`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

describe('reloj (src/clock.js)', () => {
  test('sin APP_NOW la ruta de prueba no existe: PUT /api/test/clock → 404 (falla cerrado)', async () => {
    const app = await start({ APP_NOW: undefined });
    expect((await put(app.base, { now: '2026-12-14T09:00:00-03:00' })).status).toBe(404);
  });
  test('con APP_NOW: ISO válido con zona → 204; ISO inválido o sin zona → 400', async () => {
    const app = await start({ APP_NOW: '2026-12-14T09:00:00-03:00' });
    expect((await put(app.base, { now: '2026-12-14T10:15:00-03:00' })).status).toBe(204);
    for (const now of ['2026-12-14 10:15', '2026-12-14T10:15:00', 'mañana', '2026-13-40T10:15:00-03:00', 42, null]) {
      const r = await put(app.base, { now });
      expect(r.status, `now=${JSON.stringify(now)}`).toBe(400);
      expect((await r.json()).field).toBe('now');
    }
  });
  test('APP_NOW inválido: la app no arranca (no queda con una hora inventada)', async () => {
    const r = await start({ APP_NOW: 'ayer' });
    expect(r.exited).not.toBe(undefined);
    expect(r.exited).not.toBe(0);
  });
});

describe('now()', () => {
  test('con APP_NOW devuelve ese instante y no avanza solo; sin APP_NOW es la hora real', async () => {
    const { execFileSync } = await import('node:child_process');
    const run = (env) => execFileSync(process.execPath, ['-e', "const c=require('./src/clock');const a=c.now().toISOString();setTimeout(()=>{console.log(a, c.now().toISOString())},30)"], { cwd: ROOT, env: { ...process.env, ...env } }).toString().trim().split(' ');
    const [a, b] = run({ APP_NOW: '2026-12-14T09:00:00-03:00' });
    expect(a).toBe('2026-12-14T12:00:00.000Z');
    expect(b).toBe(a);
    const env = { ...process.env }; delete env.APP_NOW;
    const [c] = execFileSync(process.execPath, ['-e', "console.log(require('./src/clock').now().getTime())"], { cwd: ROOT, env }).toString().trim().split(' ');
    expect(Math.abs(Number(c) - Date.now())).toBeLessThan(5_000);
  });
});
