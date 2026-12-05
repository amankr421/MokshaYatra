const mongoose = require('mongoose');

// Phase 12 finding: with no explicit timeouts, a queued query against an
// unreachable MongoDB (e.g. wrong URI, network partition, Atlas down)
// hangs for ~10s (Mongoose's default bufferTimeoutMS) before failing —
// meaning every affected request hangs that long too, which is a real
// production robustness problem (slow, resource-consuming failures
// instead of fast, clean ones), not just a test-environment annoyance.
// Bounded here so a DB outage fails fast instead of hanging. Configurable
// via env so tests can set it even faster (see tests/setup.js).
const BUFFER_TIMEOUT_MS = Number(process.env.DB_BUFFER_TIMEOUT_MS) || 5000;
mongoose.set('bufferTimeoutMS', BUFFER_TIMEOUT_MS);

async function connectDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error('MONGODB_URI is not set.');
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  console.log('MongoDB connected and indexes initialized');
}

module.exports = connectDB;
