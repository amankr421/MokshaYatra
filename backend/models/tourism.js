const mongoose = require('mongoose');

const catalogSchema = () => new mongoose.Schema({
  _id: String,
  content: { type: mongoose.Schema.Types.Mixed, required: true },
}, { timestamps: true });

const enquirySchema = new mongoose.Schema({
  _id: String,
  reference: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  name: String,
  email: String,
  phone: String,
  packageId: String,
  packageTitle: String,
  preferences: mongoose.Schema.Types.Mixed,
  status: String,
  quote: mongoose.Schema.Types.Mixed,
  quoteHistory: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  decisionAt: Date,
}, { timestamps: true });
enquirySchema.index({ userId: 1, createdAt: -1, _id: -1 });
enquirySchema.index({ status: 1, createdAt: -1, _id: -1 });
enquirySchema.index({ createdAt: -1, _id: -1 });

module.exports = {
  TourismDestination: mongoose.model('TourismDestination', catalogSchema()),
  TourismPackage: mongoose.model('TourismPackage', catalogSchema()),
  TourismEnquiry: mongoose.model('TourismEnquiry', enquirySchema),
};
