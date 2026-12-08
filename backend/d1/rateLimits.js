const { createHash } = require('node:crypto');
const { database } = require('./context');

async function countRequest(group, key, interval) {
  const now = Date.now();
  const id = createHash('sha256').update(`${group}:${key}`).digest('hex');
  const { hits, expires } = await database().prepare(`INSERT INTO request_limits(id, hits, expires) VALUES (?, 1, ?)
    ON CONFLICT(id) DO UPDATE SET hits = CASE WHEN expires <= ? THEN 1 ELSE hits + 1 END,
    expires = CASE WHEN expires <= ? THEN excluded.expires ELSE expires END RETURNING hits, expires`)
    .bind(id, now + interval, now, now).first();
  return { hits, retryAfter: Math.max(1, Math.ceil((expires - now) / 1000)) };
}

function limitRequests(group, max, interval, message, key) {
  return async (req, res, next) => {
    const address = key ? key(req) : req.get('CF-Connecting-IP') || req.ip || 'unknown';
    try {
      const { hits, retryAfter } = await countRequest(group, address, interval);
      if (hits <= max) return next();
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ success: false, message });
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = {
  countRequest,
  notificationReadLimiter: limitRequests('notificationRead', 90, 600000, 'Too many notification requests.', (req) => req.user.id),
  notificationWriteLimiter: limitRequests('notificationWrite', 60, 600000, 'Too many notification changes.', (req) => req.user.id),
  notificationAdminReadLimiter: limitRequests('notificationAdminRead', 120, 600000, 'Too many notification requests.', (req) => req.admin.id),
  notificationAdminWriteLimiter: limitRequests('notificationAdminWrite', 30, 600000, 'Too many notification changes.', (req) => req.admin.id),
  recoveryRequestLimiter: limitRequests('recoveryRequestIp', 8, 900000, 'Too many requests. Please try again in a few minutes.'),
  recoveryResetLimiter: limitRequests('recoveryResetIp', 15, 900000, 'Too many requests. Please try again in a few minutes.'),
  authLimiter: limitRequests('auth', 10, 900000, 'Too many attempts. Please try again in a few minutes.'),
  adminFreshLimiter: limitRequests('adminVerification', 10, 900000, 'Too many verification attempts. Please try again in a few minutes.', (req) => req.admin.id),
  aiLimiter: limitRequests('chat', 20, 60000, 'Too many requests. Please slow down.'),
  aiDailyLimit: limitRequests('chatDaily', 100, 86400000, 'The assistant reached its daily limit. Use the contact form for help.', () => 'assistant'),
  enquiryLimiter: limitRequests('enquiry', 15, 600000, 'Too many submissions. Please try again shortly.'),
  tourismLimiter: limitRequests('tourism', 15, 600000, 'Too many tourism requests. Please try again shortly.', (req) => req.user.id),
  tourismPreviewLimiter: limitRequests('tourismPreview', 120, 600000, 'Please wait before checking availability again.', (req) => req.user.id),
  reviewLimiter: limitRequests('review', 10, 900000, 'Too many review attempts. Please try again shortly.', (req) => req.user.id),
};
