const form = document.getElementById('form');
const error = document.getElementById('error');
const submit = document.getElementById('submit');

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  error.textContent = '';
  submit.disabled = true;
  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.getElementById('email').value,
        password: document.getElementById('password').value,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      window.location.href = data.home;
      return;
    }
    error.textContent = data.message || 'No pudimos iniciar sesión. Intentá de nuevo.';
  } catch {
    error.textContent = 'No pudimos conectar. Intentá de nuevo.';
  } finally {
    submit.disabled = false;
  }
});
