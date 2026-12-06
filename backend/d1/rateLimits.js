const { createHash } = require('node:crypto');
const { database } = require('./context');

function limitRequests(group, max, interval, message, key) {
  return async (req, res, next) => {
    const now = Date.now();
    const address = key ? key(req) : req.get('CF-Connecting-IP') || req.ip || 'unknown';
    const id = createHash('sha256').update(`${group}:${address}`).digest('hex');
    try {
      const { hits, expires } = await database().prepare(`INSERT INTO request_limits(id, hits, expires) VALUES (?, 1, ?)
        ON CONFLICT(id) DO UPDATE SET hits = CASE WHEN expires <= ? THEN 1 ELSE hits + 1 END,
        expires = CASE WHEN expires <= ? THEN excluded.expires ELSE expires END RETURNING hits, expires`)
        .bind(id, now + interval, now, now).first();
      if (hits <= max) return next();
      res.set('Retry-After', String(Math.ceil((expires - now) / 1000)));
      return res.status(429).json({ success: false, message });
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = {
  authLimiter: limitRequests('auth', 10, 900000, 'Too many attempts. Please try again in a few minutes.'),
  adminFreshLimiter: limitRequests('adminVerification', 10, 900000, 'Too many verification attempts. Please try again in a few minutes.', (req) => req.admin.id),
  aiLimiter: limitRequests('chat', 20, 60000, 'Too many requests. Please slow down.'),
  aiDailyLimit: limitRequests('chatDaily', 100, 86400000, 'The assistant reached its daily limit. Use the contact form for help.', () => 'assistant'),
  enquiryLimiter: limitRequests('enquiry', 15, 600000, 'Too many submissions. Please try again shortly.'),
  tourismLimiter: limitRequests('tourism', 15, 600000, 'Too many tourism requests. Please try again shortly.', (req) => req.user.id),
  reviewLimiter: limitRequests('review', 10, 900000, 'Too many review attempts. Please try again shortly.', (req) => req.user.id),
};
