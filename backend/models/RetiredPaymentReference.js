const mongoose = require('mongoose');

// Keep only the reference digest so deleting a booking cannot make its UTR reusable.
const schema = new mongoose.Schema({ _id: String }, { versionKey: false });

module.exports = mongoose.model('RetiredPaymentReference', schema);
