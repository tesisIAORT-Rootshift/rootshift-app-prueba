const ALLOWED_DOMAIN = 'facultad.example';
const MIN_PASSWORD = 8;
// scrypt cost grows with input; cap it so the endpoint is not a CPU sink.
const MAX_PASSWORD = 128;

const MSG = {
  emailRequired: 'Ingresá tu mail.',
  domain: `Solo se aceptan mails @${ALLOWED_DOMAIN}.`,
  passwordRequired: 'Ingresá una contraseña.',
  passwordShort: `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`,
  passwordLong: `La contraseña no puede superar los ${MAX_PASSWORD} caracteres.`,
  duplicate: 'Ese mail ya está registrado.',
  invalidCredentials: 'Mail o contraseña incorrectos.',
  unauthenticated: 'Iniciá sesión para continuar.',
  forbidden: 'No tenés permiso para ver esta página.',
};

const LOCAL_PART = /^[A-Za-z0-9._%+-]{1,64}$/;

// Validators return { ok: true, value } or { ok: false, error, field, message }.
const fail = (error, field, message) => ({ ok: false, error, field, message });

function validateEmail(raw) {
  if (typeof raw !== 'string' || raw === '') return fail('email_required', 'email', MSG.emailRequired);
  const email = raw.toLowerCase();
  const parts = email.split('@');
  // Exactly one "@", a plain local part (no whitespace/control chars) and the exact domain.
  const valid =
    parts.length === 2 && LOCAL_PART.test(parts[0]) && parts[1] === ALLOWED_DOMAIN;
  return valid ? { ok: true, value: email } : fail('email_domain', 'email', MSG.domain);
}

function validatePassword(raw) {
  if (typeof raw !== 'string' || raw === '') return fail('password_required', 'password', MSG.passwordRequired);
  const length = [...raw].length;
  if (length < MIN_PASSWORD) return fail('password_short', 'password', MSG.passwordShort);
  if (length > MAX_PASSWORD) return fail('password_long', 'password', MSG.passwordLong);
  return { ok: true, value: raw };
}

module.exports = { validateEmail, validatePassword, fail, MSG };
