const mongoose = require('mongoose');

const siteContentSchema = new mongoose.Schema({
  _id: String,
  kind: { type: String, enum: ['image', 'video', 'visitor', 'gallery', 'tourism-photo', 'tourism-pricing'], required: true },
  data: {
    title: String,
    description: String,
    image: String,
    video: String,
    place: String,
    source: String,
    hidden: Boolean,
    webp: String,
    enabled: Boolean,
    maxPeople: Number,
    vehicleCapacity: Number,
    leadDays: Number,
    terms: String,
    addons: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  },
}, { timestamps: true });

siteContentSchema.index({ kind: 1, createdAt: 1 });
module.exports = mongoose.model('SiteContent', siteContentSchema);
