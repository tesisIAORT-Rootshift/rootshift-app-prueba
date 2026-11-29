// Dependency-free fixed-window limiter keyed by client IP (in-memory, per process).
const DEFAULTS = { max: 20, windowMs: 60_000 };

function rateLimit({ max = DEFAULTS.max, windowMs = DEFAULTS.windowMs } = {}) {
  const hits = new Map();
  let nextSweep = 0;
  return (req, res, next) => {
    const now = Date.now();
    // Sweep expired entries at most once per window, not on every request.
    if (now >= nextSweep) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      nextSweep = now + windowMs;
    }
    const key = req.ip || 'unknown';
    let entry = hits.get(key);
    // An entry can expire between sweeps; start a fresh window for it.
    if (!entry || entry.resetAt <= now) {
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

module.exports = { rateLimit, DEFAULTS };
