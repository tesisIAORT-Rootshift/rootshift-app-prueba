const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;
const EMAIL = /^[A-Za-z0-9._%+-]{1,64}@facultad\.example$/i;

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

module.exports = { validateRegistration };
