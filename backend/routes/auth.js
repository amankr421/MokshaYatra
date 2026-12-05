const express = require('express');
const router = express.Router();
const asyncHandler = require('../middleware/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiters');
const validateStringFields = require('../middleware/validateStringFields');
const { register, login, me } = require('../controllers/authController');

router.use((req, res, next) => {
  if (process.env.PUBLIC_CUSTOMER_ACCOUNTS === 'false') {
    return res.status(404).json({ success: false, message: 'Customer accounts are currently unavailable.' });
  }
  return next();
});

router.post(
  '/register',
  authLimiter,
  validateStringFields(['email', 'password', 'firstName', 'lastName', 'phone']),
  asyncHandler(register)
);
router.post('/login', authLimiter, validateStringFields(['email', 'password']), asyncHandler(login));
router.get('/me', requireAuth, asyncHandler(me));

module.exports = router;
