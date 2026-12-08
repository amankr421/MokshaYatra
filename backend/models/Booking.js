const mongoose = require('mongoose');
const packages = require('../config/packages');

const transferSchema = new mongoose.Schema({
  reference: { type: String, required: true },
  amountPaise: { type: Number, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], required: true },
  submittedAt: { type: Date, required: true },
  reviewedAt: Date,
  reviewedBy: mongoose.Schema.Types.ObjectId,
  reason: String,
  method: { type: String, enum: ['upi', 'bank'] },
  receipt: {
    number: String,
    paidTotalPaise: Number,
    balancePaise: Number,
    bookingStatus: String,
  },
});

const bookingSchema = new mongoose.Schema({
  bookingId: { type: String, required: true, unique: true },
  requestKey: { type: String, select: false },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  name: { type: String, required: true },
  mobile: { type: String, required: true },
  email: { type: String, required: true },
  service: { type: String, enum: ['tourism'] },
  tourismReference: String,
  tourismStage: String,
  tourismPricing: mongoose.Schema.Types.Mixed,
  tourismPriceOffer: mongoose.Schema.Types.Mixed,
  tourismCheckout: mongoose.Schema.Types.Mixed,
  tourismTravel: mongoose.Schema.Types.Mixed,
  tourismActivity: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  address: String,
  travelDate: { type: Date, required: true },
  peopleCount: { type: Number, required: true },
  trip: {
    pickupPoint: String,
    pickupTime: String,
    hotelName: String,
    hotelAddress: String,
    hotelBookingRef: String,
    hotelPhotoUrl: String,
    cabType: String,
    cabPhotoUrl: String,
    driverName: String,
    driverPhone: String,
    vehicleNumber: String,
    ritualTime: String,
    priestName: String,
    ritualMeetingPoint: String,
    dayOne: String,
    dayTwo: String,
    operatorNote: String,
    sightseeing: {
      type: [new mongoose.Schema({ name: String, note: String, photoUrl: String }, { _id: false })],
      default: undefined,
    },
  },
  package: {
    type: { type: String, required: true, validate(value) {
      return this.service === 'tourism' ? value.length <= 120 : Object.hasOwn(packages, value);
    } },
    price: { type: Number, required: true },
  },
  payment: {
    type: { type: String, enum: ['full', 'advance'] },
    paidAmount: Number,
    remainingAmount: Number,
    status: String,
    upiId: String,
    mode: { type: String, enum: ['demo', 'live'] },
    transfers: { type: [transferSchema], default: undefined },
    verifiedReferences: { type: [String], default: undefined, select: false },
  },
  status: {
    type: String,
    enum: ['pending', 'contacted', 'confirmed', 'completed', 'cancelled'],
    default: 'pending',
  },
  statusHistory: [{
    status: String,
    changedAt: Date,
    changedBy: mongoose.Schema.Types.ObjectId,
    actor: String,
  }],
  customerArchivedAt: Date,
  deletedAt: Date,
  deletedBy: { type: mongoose.Schema.Types.ObjectId, select: false },
  purgeAt: Date,
  createdAt: { type: Date, default: Date.now },
}, { optimisticConcurrency: true, toJSON: { versionKey: false } });

bookingSchema.index({ requestKey: 1 }, { unique: true, sparse: true });
// Reserve a UTR when the operator credits it. An unverified claim cannot reserve someone else's reference.
bookingSchema.index({ 'payment.verifiedReferences': 1 }, { unique: true, sparse: true });
bookingSchema.index({ userId: 1, createdAt: -1 });
bookingSchema.index({ createdAt: -1, _id: -1 });
bookingSchema.index({ status: 1, createdAt: -1 });
bookingSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });
bookingSchema.index({ deletedAt: -1, _id: -1 }, { partialFilterExpression: { deletedAt: { $exists: true } } });

bookingSchema.statics.activeFilter = function () {
  return { deletedAt: { $exists: false } };
};

module.exports = mongoose.model('Booking', bookingSchema);
