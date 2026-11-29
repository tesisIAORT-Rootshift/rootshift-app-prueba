const REJECTIONS = {
  email_required: { status: 400, field: 'email', message: 'Ingresá tu mail.' },
  email_domain: { status: 400, field: 'email', message: 'Solo se aceptan mails @facultad.example.' },
  email_duplicate: { status: 409, field: 'email', message: 'Ese mail ya está registrado.' },
  password_required: { status: 400, field: 'password', message: 'Ingresá una contraseña.' },
  password_short: { status: 400, field: 'password', message: 'La contraseña debe tener al menos 8 caracteres.' },
  password_long: { status: 400, field: 'password', message: 'La contraseña no puede superar los 128 caracteres.' },
  rate_limited: { status: 429, field: null, message: 'Demasiados intentos. Esperá un minuto e intentá de nuevo.' },
  bad_request: { status: 400, field: null, message: 'La solicitud no es válida.' },
  server_error: { status: 500, field: null, message: 'Error interno.' },
};

const reject = (res, code, status) => {
  const r = REJECTIONS[code];
  return res.status(status ?? r.status).json({ error: code, field: r.field, message: r.message });
};

module.exports = { REJECTIONS, reject };
