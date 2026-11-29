const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;
const EMAIL = /^[A-Za-z0-9._%+-]{1,64}@facultad\.example$/i;

const REJECTIONS = {
  email_required: { status: 400, field: 'email', message: 'Ingresá tu mail.' },
  email_domain: { status: 400, field: 'email', message: 'Solo se aceptan mails @facultad.example.' },
  email_duplicate: { status: 409, field: 'email', message: 'Ese mail ya está registrado.' },
  password_required: { status: 400, field: 'password', message: 'Ingresá una contraseña.' },
  password_short: { status: 400, field: 'password', message: 'La contraseña debe tener al menos 8 caracteres.' },
  password_long: { status: 400, field: 'password', message: 'La contraseña no puede superar los 128 caracteres.' },
};

const isBlank = (v) => typeof v !== 'string' || v.length === 0;

// Returns the error code of the first violated rule (email, then password), or null.
function validateRegistration({ email, password } = {}) {
  if (isBlank(email)) return 'email_required';
  if (!EMAIL.test(email)) return 'email_domain';
  if (isBlank(password)) return 'password_required';
  if (password.length < MIN_PASSWORD) return 'password_short';
  if (password.length > MAX_PASSWORD) return 'password_long';
  return null;
}

module.exports = { validateRegistration, REJECTIONS };
