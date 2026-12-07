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
if (typeof MOKSHAYATRA_D1 !== 'undefined' && MOKSHAYATRA_D1) {
  const { recoveryRequestLimiter, recoveryResetLimiter } = require('../d1/rateLimits');
  const { requestReset, resetPassword } = require('../controllers/customerRecovery');
  router.post('/forgot-password', recoveryRequestLimiter, asyncHandler(requestReset));
  router.post('/reset-password', recoveryResetLimiter, asyncHandler(resetPassword));
} else {
  router.post(['/forgot-password', '/reset-password'], (_req, res) =>
    res.status(503).json({ success: false, message: 'Password recovery email is currently unavailable. Please try again later or contact MokshaYatra.' }));
}
router.get('/me', requireAuth, asyncHandler(me));

module.exports = router;
