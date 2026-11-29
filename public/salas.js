const form = document.getElementById('form');
const capInput = document.getElementById('capacidadMin');
const eqSelect = document.getElementById('equipamiento');
const errorEl = document.getElementById('filter-error');
const summary = document.getElementById('summary');
const results = document.getElementById('results');
const empty = document.getElementById('empty');

function equipmentText(s) {
  if (s.pizarra && s.pantalla) return 'Pizarra y pantalla';
  if (s.pizarra) return 'Pizarra';
  if (s.pantalla) return 'Pantalla';
  return 'Sin equipamiento';
}

function clearResults() {
  results.replaceChildren();
  empty.hidden = true;
  summary.textContent = '';
}

function render(salas) {
  results.replaceChildren(
    ...salas.map((s) => {
      const li = document.createElement('li');
      const h = document.createElement('h2');
      h.textContent = s.nombre;
      const p = document.createElement('p');
      p.textContent = `Capacidad: ${s.capacidad} personas · ${equipmentText(s)}`;
      li.append(h, p);
      return li;
    }),
  );
  empty.hidden = salas.length > 0;
  summary.textContent =
    salas.length === 0 ? 'Sin salas que coincidan.' : salas.length === 1 ? '1 sala encontrada.' : `${salas.length} salas encontradas.`;
}

function showError(message) {
  clearResults();
  errorEl.textContent = message;
}

// Only the latest request may touch the page; older responses are dropped.
let latest = 0;

async function load() {
  const mine = ++latest;
  errorEl.textContent = '';
  capInput.removeAttribute('aria-invalid');
  const params = new URLSearchParams();
  if (capInput.value) params.set('capacidadMin', capInput.value);
  if (eqSelect.value) params.set('equipamiento', eqSelect.value);
  try {
    const res = await fetch(`/api/salas?${params}`);
    const data = await res.json().catch(() => ({}));
    if (mine !== latest) return;
    if (res.ok && Array.isArray(data.salas)) return render(data.salas);
    showError(data.message || 'No pudimos cargar las salas. Intentá de nuevo.');
    if (!res.ok && data.field === 'capacidadMin') {
      capInput.setAttribute('aria-invalid', 'true');
      capInput.focus();
    }
  } catch {
    if (mine !== latest) return;
    showError('No pudimos conectar con el servidor. Intentá de nuevo.');
  }
}

form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  load();
});
load();
