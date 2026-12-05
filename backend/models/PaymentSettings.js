const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  _id: String,
  mode: { type: String, enum: ['demo', 'live', 'disabled'], required: true },
  accountName: String,
  bankName: String,
  accountNumber: String,
  ifsc: String,
  upiId: String,
  updatedBy: mongoose.Schema.Types.ObjectId,
}, { timestamps: true });

module.exports = mongoose.model('PaymentSettings', schema);
