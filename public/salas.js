(function () {
  var form = document.getElementById('filtros');
  var list = document.getElementById('results');
  var summary = document.getElementById('summary');
  var empty = document.getElementById('empty');
  var error = document.getElementById('error');

  function equipo(s) {
    if (s.pizarra && s.pantalla) return 'Pizarra y pantalla';
    if (s.pizarra) return 'Pizarra';
    if (s.pantalla) return 'Pantalla';
    return 'Sin equipamiento';
  }

  function render(salas) {
    list.replaceChildren();
    salas.forEach(function (s) {
      var li = document.createElement('li');
      var h2 = document.createElement('h2');
      h2.textContent = s.nombre;
      var p = document.createElement('p');
      p.textContent = 'Capacidad: ' + s.capacidad + ' personas · ' + equipo(s);
      li.append(h2, p);
      list.append(li);
    });
    empty.hidden = salas.length !== 0;
    summary.textContent = salas.length === 0 ? 'Sin salas que coincidan.' : salas.length + (salas.length === 1 ? ' sala encontrada.' : ' salas encontradas.');
  }

  function load() {
    var params = new URLSearchParams();
    var cap = form.elements.capacidadMin.value.trim();
    var eq = form.elements.equipamiento.value;
    if (cap) params.set('capacidadMin', cap);
    if (eq) params.set('equipamiento', eq);
    var qs = params.toString();
    return fetch('/api/salas' + (qs ? '?' + qs : ''))
      .then(function (res) { return res.json().then(function (body) { return { ok: res.ok, body: body }; }); })
      .then(function (r) {
        if (!r.ok) {
          error.textContent = r.body.message;
          error.hidden = false;
          list.replaceChildren();
          empty.hidden = true;
          summary.textContent = '';
          return;
        }
        error.hidden = true;
        render(r.body.salas);
      })
      .catch(function () {
        error.textContent = 'No se pudieron cargar las salas.';
        error.hidden = false;
      });
  }

  form.addEventListener('submit', function (e) { e.preventDefault(); load(); });
  load();
})();
