const express = require('express');
const Booking = require('../models/Booking');
const User = require('../models/User');
const Review = require('../models/PilgrimReview');
const { requireAuth } = require('../middleware/auth');
const { requireAdminSession } = require('../controllers/adminController');
const { reviewLimiter } = require('../middleware/rateLimiters');
const asyncHandler = require('../middleware/asyncHandler');
const httpError = require('../services/httpError');

const router = express.Router();
const admin = asyncHandler(requireAdminSession);
const reviewable = (userId) => ({ userId, status: { $ne: 'cancelled' }, ...Booking.activeFilter() });

async function listReviews(req, res, filter, fields, limit) {
  const page = Number(req.query.page ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw httpError(400, 'Invalid page.');
  const rows = await Review.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit + 1).select(fields).lean();
  res.json({ data: rows.slice(0, limit), hasMore: rows.length > limit });
}

router.get('/', asyncHandler((req, res) => listReviews(req, res, { status: 'published' }, 'name rating message createdAt', 6)));

router.get('/mine', requireAuth, asyncHandler(async (req, res) => {
  const page = Number(req.query.page ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw httpError(400, 'Invalid page.');
  const bookings = await Booking.find(reviewable(req.user.id)).select('bookingId package.type travelDate')
    .sort({ travelDate: -1, _id: -1 }).skip((page - 1) * 20).limit(21).lean();
  const items = bookings.slice(0, 20);
  const reviews = await Review.find({ userId: req.user.id, bookingId: { $in: items.map((item) => item.bookingId) } })
    .select('bookingId status').lean();
  const statuses = new Map(reviews.map((review) => [review.bookingId, review.status]));
  res.json({ data: items.map(({ bookingId, package: pkg, travelDate }) => ({
    bookingId, packageType: pkg.type, travelDate, reviewStatus: statuses.get(bookingId) || null,
  })), hasMore: bookings.length > 20 });
}));

router.post('/', requireAuth, reviewLimiter, asyncHandler(async (req, res) => {
  const { bookingId, rating, message } = req.body || {};
  if (typeof bookingId !== 'string' || !/^MY-[A-F\d]{8,40}$/i.test(bookingId) ||
      !Number.isInteger(rating) || rating < 1 || rating > 5 ||
      typeof message !== 'string' || !message.trim() || message.trim().length > 800) {
    throw httpError(400, 'Choose a booking and a rating, and write a review of up to 800 characters.');
  }
  if (!await Booking.exists({ ...reviewable(req.user.id), bookingId })) {
    throw httpError(403, 'You can review a package booked through your own account.');
  }
  const user = await User.findById(req.user.id).select('firstName lastName').lean();
  if (!user) throw httpError(401, 'Your account is unavailable.');
  try {
    await Review.create({ userId: req.user.id, bookingId, name: user.firstName + ' ' + Array.from(user.lastName)[0] + '.', rating, message: message.trim() });
  } catch (error) {
    if (error.code === 11000) throw httpError(409, 'A review was already submitted for this booking.');
    throw error;
  }
  res.status(201).json({ status: 'pending' });
}));

router.get('/moderation', admin, asyncHandler((req, res) => {
  const status = req.query.status ?? 'pending';
  if (!['pending', 'published', 'hidden'].includes(status)) throw httpError(400, 'Invalid review filter.');
  return listReviews(req, res, { status }, 'bookingId name rating message status createdAt', 20);
}));

router.patch('/moderation/:id', admin, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};
  if (!/^[a-f0-9]{24}$/i.test(id) || !['published', 'hidden', 'removed'].includes(status)) throw httpError(400, 'Invalid review action.');
  const update = { $set: { status } };
  if (status === 'removed') update.$unset = { message: '', rating: '', name: '' };
  const result = await Review.updateOne({ _id: id, status: { $ne: 'removed' } }, update);
  if (!result.matchedCount) throw httpError(404, 'Review not found.');
  res.sendStatus(204);
}));

module.exports = router;
