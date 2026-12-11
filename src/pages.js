const path = require('node:path');
const { MSG } = require('./validation');
const { ROLES } = require('./roles');

const PUBLIC_PAGES = new Set(['/', '/index.html', '/login.html']);
const ADMIN_PAGES = new Set(['/admin.html']);

// Same normalisation the static handler applies, so no spelling of a path slips past the gate.
function normalize(rawPath) {
  let p;
  try {
    p = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  return path.posix.normalize(p.replace(/\\/g, '/')).toLowerCase();
}

const isPage = (p) => p.endsWith('/') || p.endsWith('.html');

// Pages need a session (admin pages need the admin role); assets stay public. Fails closed.
function pageGate() {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const p = normalize(req.path);
    if (p !== null && !isPage(p)) return next();
    if (p !== null && PUBLIC_PAGES.has(p)) return next();
    // Protected pages must never be cached, or logout would still show them from history.
    res.set('Cache-Control', 'no-store');
    if (!req.user) return res.redirect(302, '/login.html');
    if (p !== null && ADMIN_PAGES.has(p) && req.user.role !== ROLES.ADMIN) {
      return res
        .status(403)
        .type('html')
        .send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Sin permiso</title></head><body><main><p>${MSG.forbidden}</p></main></body></html>`);
    }
    return next();
  };
}

module.exports = { pageGate };
