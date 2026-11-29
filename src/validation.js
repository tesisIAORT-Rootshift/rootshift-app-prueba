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
};

// Returns the normalized (lowercase) email, or an error object.
function validateEmail(raw) {
  if (typeof raw !== 'string' || raw === '') return { error: 'email_required', message: MSG.emailRequired };
  const email = raw.toLowerCase();
  // Exactly one "@", non-empty local part without whitespace, and the exact domain.
  const parts = email.split('@');
  const ok =
    parts.length === 2 && parts[0].length > 0 && !/\s/.test(email) && parts[1] === ALLOWED_DOMAIN;
  return ok ? { email } : { error: 'email_domain', message: MSG.domain };
}

function validatePassword(raw) {
  if (typeof raw !== 'string' || raw === '') return { error: 'password_required', message: MSG.passwordRequired };
  const length = [...raw].length;
  if (length < MIN_PASSWORD) return { error: 'password_short', message: MSG.passwordShort };
  if (length > MAX_PASSWORD) return { error: 'password_long', message: MSG.passwordLong };
  return {};
}

module.exports = { validateEmail, validatePassword, MSG };
