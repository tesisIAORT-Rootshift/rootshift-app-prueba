const form = document.getElementById('registro');
const fields = { email: document.getElementById('email'), password: document.getElementById('password') };
const errors = { email: document.getElementById('email-error'), password: document.getElementById('password-error') };
const status = document.getElementById('status');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  for (const el of Object.values(errors)) el.textContent = '';
  for (const el of Object.values(fields)) el.removeAttribute('aria-invalid');
  status.textContent = '';
  try {
    const res = await fetch('/api/registro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: fields.email.value, password: fields.password.value }),
    });
    const body = await res.json();
    if (res.status === 201) {
      status.textContent = 'Cuenta creada.';
      form.reset();
    } else if (body.field && errors[body.field]) {
      errors[body.field].textContent = body.message;
      fields[body.field].setAttribute('aria-invalid', 'true');
      fields[body.field].focus();
    } else {
      status.textContent = body.message;
    }
  } catch {
    status.textContent = 'No se pudo conectar. Intentá de nuevo.';
  }
});
