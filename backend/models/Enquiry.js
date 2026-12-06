const mongoose = require('mongoose');

const replySchema = new mongoose.Schema({
  author: { type: String, enum: ['admin', 'customer'], required: true },
  message: { type: String, required: true, maxlength: 2000 },
  createdAt: { type: Date, required: true },
}, { _id: false });

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  name: { type: String, required: true },
  email: { type: String, required: true },
  message: { type: String, required: true },
  replies: [replySchema],
  replyCount: Number,
  lastActivityAt: Date,
  resolvedAt: Date,
  resolvedBy: mongoose.Schema.Types.ObjectId,
}, { timestamps: true });

schema.index({ createdAt: -1, _id: -1 });
schema.index({ userId: 1, lastActivityAt: -1, _id: -1 });

schema.statics.inbox = async function ({ open, category, page, limit }) {
  const [result] = await this.aggregate([
    { $match: open ? { resolvedAt: { $exists: false } } : {} },
    { $lookup: {
      from: 'bookings', localField: 'userId', foreignField: 'userId', as: 'activeBooking',
      pipeline: [
        { $match: { userId: { $exists: true }, deletedAt: { $exists: false }, status: { $in: ['pending', 'contacted', 'confirmed', 'completed'] } } },
        { $limit: 1 },
        { $project: { _id: 1 } },
      ],
    } },
    { $set: {
      category: { $cond: [
        { $eq: [{ $ifNull: ['$userId', null] }, null] }, 'legacy',
        { $cond: [{ $gt: [{ $size: '$activeBooking' }, 0] }, 'booked', 'account'] },
      ] },
      activity: { $ifNull: ['$lastActivityAt', '$createdAt'] },
      replyPriority: { $cond: [
        { $and: [
          { $eq: [{ $ifNull: ['$resolvedAt', null] }, null] },
          { $ne: [{ $ifNull: [{ $arrayElemAt: ['$replies.author', -1] }, 'customer'] }, 'admin'] },
        ] }, 0, 1,
      ] },
    } },
    ...(category ? [{ $match: { category } }] : []),
    { $set: { priority: { $indexOfArray: [['booked', 'account', 'legacy'], '$category'] } } },
    { $facet: {
      data: [{ $sort: { priority: 1, replyPriority: 1, activity: -1, _id: -1 } }, { $skip: (page - 1) * limit }, { $limit: limit }],
      count: [{ $count: 'total' }],
    } },
  ]);
  return { data: result.data, total: result.count[0]?.total || 0 };
};

module.exports = mongoose.model('Enquiry', schema);
