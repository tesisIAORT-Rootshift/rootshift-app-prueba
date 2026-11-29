const DOMAIN = '@facultad.example';
const LOCAL_PART = /^[A-Za-z0-9._%+-]{1,64}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

const MESSAGES = {
  email_required: 'Ingresá tu mail.',
  email_domain: 'Solo se aceptan mails @facultad.example.',
  password_required: 'Ingresá una contraseña.',
  password_short: `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`,
  password_long: `La contraseña no puede superar los ${MAX_PASSWORD} caracteres.`,
};

const fail = (status, error, field, message) => ({ ok: false, status, error, field, message });

// Order matters: email, then password. Duplicates are checked later, against the database.
function validateRegistration({ email, password } = {}) {
  if (typeof email !== 'string' || email === '') return fail(400, 'email_required', 'email', MESSAGES.email_required);
  if (!isAllowedEmail(email)) return fail(400, 'email_domain', 'email', MESSAGES.email_domain);
  if (typeof password !== 'string' || password === '') return fail(400, 'password_required', 'password', MESSAGES.password_required);
  const length = [...password].length;
  if (length < MIN_PASSWORD) return fail(400, 'password_short', 'password', MESSAGES.password_short);
  if (length > MAX_PASSWORD) return fail(400, 'password_long', 'password', MESSAGES.password_long);
  return { ok: true, email: email.toLowerCase(), password };
}

function isAllowedEmail(email) {
  const at = email.lastIndexOf('@');
  if (at < 0) return false;
  return email.slice(at).toLowerCase() === DOMAIN && LOCAL_PART.test(email.slice(0, at));
}

module.exports = { validateRegistration, MAX_PASSWORD };
