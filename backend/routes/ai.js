const express = require('express');
const router = express.Router();
const asyncHandler = require('../middleware/asyncHandler');
const { aiLimiter, aiDailyLimit } = require('../middleware/rateLimiters');
const { chat, recommend } = require('../controllers/aiController');

function requireAiEnabled(req, res, next) {
  if (process.env.AI_ENABLED !== 'true' ||
      (process.env.NODE_ENV === 'production' && (process.env.AI_INTERNAL_TOKEN?.length || 0) < 32)) {
    return res.status(503).json({ success: false, message: 'The AI assistant is currently unavailable.' });
  }
  return next();
}

// Both proxy straight through to the Python AI service (services/aiServiceClient.js).
// Not behind requireAuth: the chatbot is meant to be usable by
// not-yet-logged-in visitors, same as the original site's public chat
// widget. Rate-limited instead, since there's no login to gate abuse here.
router.post('/chat', requireAiEnabled, aiLimiter, aiDailyLimit, asyncHandler(chat));
router.post('/recommend', requireAiEnabled, aiLimiter, aiDailyLimit, asyncHandler(recommend));

module.exports = router;
