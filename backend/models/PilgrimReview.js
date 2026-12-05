const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  bookingId: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  name: { type: String, required: true },
  rating: { type: Number, min: 1, max: 5 },
  message: String,
  status: { type: String, enum: ['pending', 'published', 'hidden', 'removed'], default: 'pending' },
}, { timestamps: true });
schema.index({ status: 1, createdAt: -1 });
schema.index({ userId: 1 });
module.exports = mongoose.model('PilgrimReview', schema);
