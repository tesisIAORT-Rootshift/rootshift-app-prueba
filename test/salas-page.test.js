import { describe, test, expect } from 'vitest';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
const require = createRequire(import.meta.url);
const { openDb } = require('../src/db.js');
const { createApp } = require('../src/app.js');

// Integration: the real page and script in jsdom against the real API.
async function withPage(fn) {
  const server = createApp(openDb(':memory:')).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const dom = await JSDOM.fromURL(`${base}/salas.html`, {
      runScripts: 'dangerously',
      resources: 'usable',
      pretendToBeVisual: true,
      beforeParse(window) { window.fetch = (url, opts) => fetch(new URL(String(url), base), opts); },
    });
    await new Promise((r) => (dom.window.document.readyState === 'complete' ? r() : dom.window.addEventListener('load', r)));
    return await fn(dom.window.document);
  } finally { server.close(); }
}
const until = async (cond) => {
  const deadline = Date.now() + 5000;
  while (!cond() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
};

describe('salas page', () => {
  test('renders each room as h2 + capacity/equipment line, one label per equipment combination', async () => {
    await withPage(async (document) => {
      await until(() => document.querySelectorAll('#results li').length === 9);
      const lis = [...document.querySelectorAll('#results li')];
      const by = (n) => lis.find((li) => li.querySelector('h2').textContent === n);
      expect(by('Sala Mercedario').querySelector('p').textContent).toBe('Capacidad: 8 personas · Pizarra y pantalla');
      expect(by('Sala Aconcagua').querySelector('p').textContent).toBe('Capacidad: 4 personas · Pizarra');
      expect(by('Sala Bermejo').querySelector('p').textContent).toBe('Capacidad: 4 personas · Pantalla');
      expect(by('Sala Domuyo').querySelector('p').textContent).toBe('Capacidad: 5 personas · Sin equipamiento');
    });
  });

  test('invalid capacidadMin shows the API message, hides empty state and clears the list', async () => {
    await withPage(async (document) => {
      await until(() => document.querySelectorAll('#results li').length === 9);
      document.querySelector('#capacidadMin').value = '-1';
      // dispatch directly: requestSubmit would stop at the browser's own min validation
      document.querySelector('form').dispatchEvent(new document.defaultView.Event('submit', { cancelable: true }));
      await until(() => !document.querySelector('#error').hidden);
      expect(document.querySelector('#error').hidden).toBe(false);
      expect(document.querySelector('#error').textContent).toBe('La capacidad mínima debe ser un número entero, 0 o mayor.');
      expect(document.querySelector('#empty').hidden).toBe(true);
      await until(() => document.querySelectorAll('#results li').length === 0);
      expect(document.querySelectorAll('#results li')).toHaveLength(0);
    });
  });
});
