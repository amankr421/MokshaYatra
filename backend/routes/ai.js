const express = require('express');
const router = express.Router();
const asyncHandler = require('../middleware/asyncHandler');
const { aiLimiter, aiDailyLimit } = require('../middleware/rateLimiters');
const { chat, recommend } = require('../controllers/aiController');
const { workersAi } = require('../services/workersAi');

function requireAiEnabled(req, res, next) {
  if (process.env.AI_ENABLED !== 'true' ||
      (process.env.NODE_ENV === 'production' && (process.env.AI_INTERNAL_TOKEN?.length || 0) < 32)) {
    return res.status(503).json({ success: false, message: 'The AI assistant is currently unavailable.' });
  }
  return next();
}

function requireChatEnabled(req, res, next) {
  if (process.env.AI_ENABLED === 'true' && workersAi.getStore()) return next();
  return requireAiEnabled(req, res, next);
}

router.post('/chat', requireChatEnabled, aiLimiter, aiDailyLimit, asyncHandler(chat));
router.post('/recommend', requireAiEnabled, aiLimiter, aiDailyLimit, asyncHandler(recommend));

module.exports = router;
