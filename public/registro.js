const form = document.getElementById('form');
const fields = {
  email: { input: document.getElementById('email'), error: document.getElementById('email-error') },
  password: { input: document.getElementById('password'), error: document.getElementById('password-error') },
};
const status = document.getElementById('status');
const submit = document.getElementById('submit');

function clear() {
  for (const f of Object.values(fields)) {
    f.error.textContent = '';
    f.input.removeAttribute('aria-invalid');
  }
  status.textContent = '';
  status.className = 'alert';
}

function show(name, message) {
  const f = fields[name];
  f.error.textContent = message;
  f.input.setAttribute('aria-invalid', 'true');
  f.input.focus();
}

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  clear();
  const email = fields.email.input.value;
  const password = fields.password.input.value;
  if (!email) return show('email', 'Ingresá tu mail.');
  if (!password) return show('password', 'Ingresá una contraseña.');

  submit.disabled = true;
  try {
    const res = await fetch('/api/registro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 201) {
      status.className = 'alert ok';
      status.textContent = `Cuenta creada para ${data.email}.`;
      form.reset();
    } else if (String(data.error).startsWith('password')) {
      show('password', data.message);
    } else if (data.message) {
      show('email', data.message);
    } else {
      status.textContent = 'No pudimos crear la cuenta. Intentá de nuevo.';
    }
  } catch {
    status.textContent = 'No pudimos conectar con el servidor. Intentá de nuevo.';
  } finally {
    submit.disabled = false;
  }
});
