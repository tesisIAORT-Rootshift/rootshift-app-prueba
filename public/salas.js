const form = document.getElementById('filtros');
const results = document.getElementById('results');
const empty = document.getElementById('empty');
const status = document.getElementById('status');
const errorEl = document.getElementById('error');

const equipo = (s) => (s.pizarra && s.pantalla ? 'Pizarra y pantalla' : s.pizarra ? 'Pizarra' : s.pantalla ? 'Pantalla' : 'Sin equipamiento');

function render(salas) {
  results.replaceChildren(
    ...salas.map((s) => {
      const li = document.createElement('li');
      const h2 = document.createElement('h2');
      h2.textContent = s.nombre;
      const p = document.createElement('p');
      p.textContent = `Capacidad: ${s.capacidad} personas · ${equipo(s)}`;
      li.append(h2, p);
      return li;
    }),
  );
  empty.hidden = salas.length > 0;
  status.textContent = salas.length ? `${salas.length} ${salas.length === 1 ? 'sala' : 'salas'}.` : 'Sin salas que coincidan.';
}

async function cargar() {
  const params = new URLSearchParams();
  for (const [k, v] of new FormData(form)) if (v !== '') params.set(k, v);
  const res = await fetch(`/api/salas?${params}`);
  const body = await res.json();
  if (!res.ok) {
    errorEl.textContent = body.message;
    errorEl.hidden = false;
    render([]);
    empty.hidden = true;
    status.textContent = '';
    return;
  }
  errorEl.hidden = true;
  render(body.salas);
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  cargar();
});
cargar();
