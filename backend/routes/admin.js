const express = require('express');
const router = express.Router();
const asyncHandler = require('../middleware/asyncHandler');
const { authLimiter } = require('../middleware/rateLimiters');
const validateStringFields = require('../middleware/validateStringFields');
const { login, me, logout, requireAdminSession } = require('../controllers/adminController');

router.post('/login', authLimiter, validateStringFields(['email', 'password']), asyncHandler(login));
router.get('/me', asyncHandler(requireAdminSession), me);
router.post('/logout', asyncHandler(logout));

module.exports = router;
