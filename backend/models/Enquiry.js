const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  message: { type: String, required: true },
  resolvedAt: Date,
  resolvedBy: mongoose.Schema.Types.ObjectId,
}, { timestamps: true });

schema.index({ createdAt: -1, _id: -1 });
module.exports = mongoose.model('Enquiry', schema);
