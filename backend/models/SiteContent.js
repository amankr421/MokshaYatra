const mongoose = require('mongoose');

const siteContentSchema = new mongoose.Schema({
  _id: String,
  kind: { type: String, enum: ['image', 'video', 'visitor', 'gallery', 'tourism-photo'], required: true },
  data: {
    title: String,
    description: String,
    image: String,
    video: String,
    place: String,
    source: String,
    hidden: Boolean,
    webp: String,
  },
}, { timestamps: true });

siteContentSchema.index({ kind: 1, createdAt: 1 });
module.exports = mongoose.model('SiteContent', siteContentSchema);
