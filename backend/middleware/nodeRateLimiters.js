const rateLimit = require('express-rate-limit');

// Auth endpoints are the classic brute-force target — cap attempts per
// IP. 10 requests / 15 min is generous enough for a real user who
// mistypes a password a few times, but stops naive credential-stuffing.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Please try again in a few minutes.' },
});

// Chat/recommend proxy to the AI service — much cheaper to abuse (no
// password guessing risk) but still worth a loose cap so one client
// can't hammer the Python service via this backend.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please slow down.' },
});

const configuredDailyLimit = Number(process.env.AI_DAILY_REQUEST_LIMIT);
const aiDailyLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: Number.isInteger(configuredDailyLimit) && configuredDailyLimit > 0 ? configuredDailyLimit : 100,
  keyGenerator: () => 'assistant',
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'The assistant reached its daily limit. Use the contact form for help.' },
});

const enquiryLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many submissions. Please try again shortly.' },
});

const tourismLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  keyGenerator: (req) => req.user.id,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many tourism requests. Please try again shortly.' },
});

const reviewLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user.id,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many review attempts. Please try again shortly.' },
});

const adminFreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.admin.id,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many verification attempts. Please try again in a few minutes.' },
});

module.exports = { authLimiter, adminFreshLimiter, aiLimiter, aiDailyLimit, enquiryLimiter, tourismLimiter, tourismPreviewLimiter: tourismLimiter, reviewLimiter };
