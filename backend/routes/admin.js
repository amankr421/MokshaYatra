const express = require('express');
const router = express.Router();
const asyncHandler = require('../middleware/asyncHandler');
const { authLimiter, adminFreshLimiter } = require('../middleware/rateLimiters');
const validateStringFields = require('../middleware/validateStringFields');
const { login, me, logout, requireAdminSession, requireFreshAdmin, changePassword, revokeAccess } = require('../controllers/adminController');

router.post('/login', authLimiter, validateStringFields(['email', 'password']), asyncHandler(login));
router.get('/me', asyncHandler(requireAdminSession), me);
router.post('/logout', asyncHandler(logout));
router.post('/password', asyncHandler(requireAdminSession), adminFreshLimiter, asyncHandler(requireFreshAdmin), asyncHandler(changePassword));
router.post('/revoke-access', asyncHandler(requireAdminSession), adminFreshLimiter, asyncHandler(requireFreshAdmin), asyncHandler(revokeAccess));

module.exports = router;
