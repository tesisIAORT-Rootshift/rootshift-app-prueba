const DOMAIN = '@facultad.example';
const LOCAL_PART = /^[A-Za-z0-9._%+-]{1,64}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

const fail = (status, error, field, message) => ({ ok: false, status, error, field, message });

// Order matters: email, then password. Duplicates are checked later, against the database.
function validateRegistration({ email, password } = {}) {
  if (typeof email !== 'string' || email === '') return fail(400, 'email_required', 'email', 'Ingresá tu mail.');
  if (typeof password !== 'string' || password === '') {
    // An invalid email still wins over a missing password.
    if (!isAllowedEmail(email)) return fail(400, 'email_domain', 'email', 'Solo se aceptan mails @facultad.example.');
    return fail(400, 'password_required', 'password', 'Ingresá una contraseña.');
  }
  if (!isAllowedEmail(email)) return fail(400, 'email_domain', 'email', 'Solo se aceptan mails @facultad.example.');
  const length = [...password].length;
  if (length < MIN_PASSWORD) return fail(400, 'password_short', 'password', 'La contraseña debe tener al menos 8 caracteres.');
  if (length > MAX_PASSWORD) return fail(400, 'password_long', 'password', 'La contraseña no puede superar los 128 caracteres.');
  return { ok: true, email: email.toLowerCase(), password };
}

function isAllowedEmail(email) {
  const at = email.lastIndexOf('@');
  if (at < 0) return false;
  return email.slice(at).toLowerCase() === DOMAIN && LOCAL_PART.test(email.slice(0, at));
}

module.exports = { validateRegistration, MAX_PASSWORD };
