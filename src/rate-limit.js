// Dependency-free fixed-window limiter keyed by client IP (in-memory, per process).
function rateLimit({ max = 20, windowMs = 60_000 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    const key = req.ip || 'unknown';
    let entry = hits.get(key);
    if (!entry) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({
        error: 'rate_limited',
        field: null,
        message: 'Demasiados intentos. Esperá un minuto e intentá de nuevo.',
      });
    }
    return next();
  };
}

module.exports = { rateLimit };
