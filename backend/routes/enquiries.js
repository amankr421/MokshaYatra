const express = require('express');
const { Enquiry } = require('../persistence');
const { requireAdminSession } = require('../controllers/adminController');
const { enquiryLimiter } = require('../middleware/rateLimiters');
const asyncHandler = require('../middleware/asyncHandler');
const httpError = require('../services/httpError');

const router = express.Router();
const admin = asyncHandler(requireAdminSession);

router.post('/', enquiryLimiter, asyncHandler(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!name || name.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !message || message.length > 2000) throw httpError(400, 'Enter a valid name, email and message of up to 2,000 characters.');
  await Enquiry.create({ name, email, message });
  res.status(201).json({ success: true, message: 'Your enquiry was received.' });
}));

router.get('/', admin, asyncHandler(async (req, res) => {
  const page = Number(req.query.page ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw httpError(400, 'Invalid page.');
  const filter = req.query.open === 'true' ? { resolvedAt: { $exists: false } } : {};
  const [data, total] = await Promise.all([
    Enquiry.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 25).limit(25),
    Enquiry.countDocuments(filter),
  ]);
  res.json({ success: true, data, total, page, limit: 25 });
}));

router.patch('/:id/resolve', admin, asyncHandler(async (req, res) => {
  const result = await Enquiry.updateOne({ _id: req.params.id, resolvedAt: { $exists: false } }, {
    $set: { resolvedAt: new Date(), resolvedBy: req.admin.id },
  });
  if (!result.matchedCount) throw httpError(409, 'This enquiry is already resolved or unavailable.');
  res.status(204).end();
}));

module.exports = router;
