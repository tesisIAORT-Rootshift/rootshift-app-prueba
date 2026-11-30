const form = document.getElementById('filtros');
const results = document.getElementById('results');
const summary = document.getElementById('summary');
const empty = document.getElementById('empty');
const error = document.getElementById('error');

const equipo = (s) => (s.pizarra && s.pantalla ? 'Pizarra y pantalla' : s.pizarra ? 'Pizarra' : s.pantalla ? 'Pantalla' : 'Sin equipamiento');

function render(salas) {
  results.replaceChildren(...salas.map((s) => {
    const li = document.createElement('li');
    const h2 = document.createElement('h2');
    h2.textContent = s.nombre;
    const p = document.createElement('p');
    p.textContent = `Capacidad: ${s.capacidad} personas · ${equipo(s)}`;
    li.append(h2, p);
    return li;
  }));
  empty.hidden = salas.length > 0;
  summary.textContent = salas.length ? `${salas.length} ${salas.length === 1 ? 'sala' : 'salas'}.` : 'Sin salas que coincidan.';
}

async function cargar() {
  const params = new URLSearchParams();
  for (const [k, v] of new FormData(form)) if (v !== '') params.set(k, v);
  error.hidden = true;
  try {
    const res = await fetch(`/api/salas?${params}`);
    const body = await res.json();
    if (!res.ok) {
      error.textContent = body.message;
      error.hidden = false;
      render([]);
      empty.hidden = true;
      summary.textContent = '';
      return;
    }
    render(body.salas);
  } catch {
    error.textContent = 'No se pudo cargar las salas.';
    error.hidden = false;
    render([]);
    empty.hidden = true;
    summary.textContent = '';
  }
}

form.addEventListener('submit', (e) => { e.preventDefault(); cargar(); });
cargar();
