const express = require('express');
const { Enquiry, User } = require('../persistence');
const { requireAdminSession } = require('../controllers/adminController');
const { requireAuth } = require('../middleware/auth');
const { enquiryLimiter } = require('../middleware/rateLimiters');
const asyncHandler = require('../middleware/asyncHandler');
const httpError = require('../services/httpError');

const router = express.Router();
const admin = asyncHandler(requireAdminSession);
const limit = 10;
const maxReplies = 40;

function pageNumber(value) {
  const page = Number(value ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw httpError(400, 'Invalid page.');
  return page;
}

function messageText(body) {
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 2000) throw httpError(400, 'Enter a message of up to 2,000 characters.');
  return message;
}

function threadId(req) {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw httpError(404, 'Enquiry unavailable.');
  return req.params.id;
}

function conversation(entry) {
  const { _id, name, message, createdAt, resolvedAt, replies = [] } = entry;
  return {
    _id, name, message, createdAt, resolvedAt,
    replies: replies.map(({ author, message, createdAt }) => ({ author, message, createdAt })),
  };
}

router.post('/', requireAuth, enquiryLimiter, asyncHandler(async (req, res) => {
  const message = messageText(req.body);
  const user = await User.findById(req.user.id).select('firstName lastName email').lean();
  if (!user) throw httpError(401, 'Sign in with an active account.');
  const createdAt = new Date();
  const entry = await Enquiry.create({
    userId: req.user.id, name: `${user.firstName} ${user.lastName}`, email: user.email,
    message, createdAt, lastActivityAt: createdAt, replyCount: 0,
  });
  res.status(201).json({ success: true, message: 'Your enquiry was received.', data: conversation(entry) });
}));

router.get('/mine', requireAuth, asyncHandler(async (req, res) => {
  const page = pageNumber(req.query.page);
  const filter = { userId: req.user.id };
  if (req.query.thread !== undefined) {
    if (typeof req.query.thread !== 'string' || !/^[a-f0-9]{24}$/i.test(req.query.thread)) throw httpError(404, 'Enquiry unavailable.');
    filter._id = req.query.thread;
  }
  const [data, total] = await Promise.all([
    Enquiry.find(filter).sort({ lastActivityAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Enquiry.countDocuments(filter),
  ]);
  res.json({ data: data.map(conversation), total, page, limit });
}));

router.get('/', admin, asyncHandler(async (req, res) => {
  const page = pageNumber(req.query.page);
  const category = req.query.category || '';
  if (!['', 'booked', 'account'].includes(category)) throw httpError(400, 'Invalid enquiry category.');
  const { data, total } = await Enquiry.inbox({ open: req.query.open === 'true', category, page, limit });
  res.json({
    success: true, data: data.map((entry) => ({ ...conversation(entry), email: entry.email, category: entry.category })),
    total, page, limit,
  });
}));

function addReply(author) {
  return asyncHandler(async (req, res) => {
    const filter = { _id: threadId(req), ...(author === 'customer' && { userId: req.user.id }) };
    const message = messageText(req.body);
    for (let attempt = 0; attempt < 3; attempt++) {
      const entry = await Enquiry.findOne(filter).lean();
      if (!entry || !entry.userId) throw httpError(404, 'Enquiry conversation unavailable.');
      const replies = entry.replies || [];
      if (replies.length >= maxReplies) throw httpError(409, 'This conversation is full. Start a new enquiry to continue.');
      const createdAt = new Date();
      const updated = await Enquiry.findOneAndUpdate({ ...filter, replyCount: entry.replyCount ?? { $exists: false } }, {
        $set: {
          replies: [...replies, { author, message, createdAt }],
          replyCount: replies.length + 1,
          lastActivityAt: createdAt,
        },
        ...(author === 'customer' && { $unset: { resolvedAt: 1, resolvedBy: 1 } }),
      }, { new: true });
      if (updated) return res.status(201).json({ data: conversation(updated) });
    }
    throw httpError(409, 'This enquiry is being updated. Please try again.');
  });
}

router.post('/mine/:id/replies', requireAuth, enquiryLimiter, addReply('customer'));
router.post('/:id/replies', admin, addReply('admin'));

router.patch('/:id/resolve', admin, asyncHandler(async (req, res) => {
  const filter = { _id: threadId(req), resolvedAt: { $exists: false } };
  if (req.body?.replyCount !== undefined) {
    const count = req.body.replyCount;
    if (!Number.isInteger(count) || count < 0 || count > maxReplies) throw httpError(400, 'Invalid reply count.');
    if (count === 0) filter.$or = [{ replyCount: 0 }, { replyCount: { $exists: false } }];
    else filter.replyCount = count;
  }
  const result = await Enquiry.updateOne(filter, {
    $set: { resolvedAt: new Date(), resolvedBy: req.admin.id },
  });
  if (!result.matchedCount) throw httpError(409, 'This enquiry changed or is already resolved. Refresh the inbox.');
  res.status(204).end();
}));

module.exports = router;
