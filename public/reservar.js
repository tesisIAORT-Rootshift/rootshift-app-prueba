const fecha = document.getElementById('fecha');
const resumen = document.getElementById('resumen');
const lista = document.getElementById('salas');
const salaSel = document.getElementById('sala');
const mensaje = document.getElementById('mensaje');

function say(text, ok) {
  mensaje.textContent = text;
  mensaje.className = ok ? 'ok' : 'error';
}

async function cargar() {
  if (!fecha.value) return;
  const res = await fetch(`/api/disponibilidad?fecha=${encodeURIComponent(fecha.value)}`);
  if (res.status === 401) return location.assign('/login.html');
  const body = await res.json();
  if (!res.ok) {
    resumen.textContent = body.message;
    lista.replaceChildren();
    return;
  }
  resumen.textContent = body.franjas.length ? `Franjas de 30 minutos del ${body.fecha}.` : 'Ese día no se puede reservar.';
  lista.replaceChildren(
    ...body.salas.map((s) => {
      const li = document.createElement('li');
      const h = document.createElement('h2');
      h.textContent = s.nombre;
      const p = document.createElement('p');
      p.textContent = s.ocupadas.length ? `Ocupada: ${s.ocupadas.join(', ')}` : 'Libre todo el día';
      li.append(h, p);
      return li;
    }),
  );
  const current = salaSel.value;
  salaSel.replaceChildren(
    ...body.salas.map((s) => {
      const o = document.createElement('option');
      o.value = s.id;
      o.textContent = s.nombre;
      return o;
    }),
  );
  if (current) salaSel.value = current;
}

document.getElementById('dia-form').addEventListener('submit', (e) => {
  e.preventDefault();
  cargar();
});

document.getElementById('reserva-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/reservas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      salaId: Number(salaSel.value),
      fecha: fecha.value,
      inicio: document.getElementById('inicio').value,
      fin: document.getElementById('fin').value,
    }),
  });
  if (res.status === 401) return location.assign('/login.html');
  const body = await res.json();
  if (res.ok) {
    say(`Reserva confirmada: ${body.fecha} de ${body.inicio} a ${body.fin}.`, true);
    cargar();
  } else {
    say(body.message, false);
  }
});
