// One-time / idempotent script to create (or update the password of) the
// first admin account from ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME in
// .env. There's no admin self-registration endpoint on purpose — admins
// are provisioned out-of-band. Run with: npm run seed:admin
require('dotenv').config();
const mongoose = require('mongoose');
const Admin = require('../models/Admin');

async function seed() {
  const { MONGODB_URI, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;

  if (!MONGODB_URI) {
    console.error('MONGODB_URI is not set in .env');
    process.exit(1);
  }
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env before seeding.');
    process.exit(1);
  }
  if (ADMIN_PASSWORD.length < 12 || Buffer.byteLength(ADMIN_PASSWORD, 'utf8') > 72) {
    throw new Error('Use an admin password of at least 12 characters and at most 72 UTF-8 bytes.');
  }

  await mongoose.connect(MONGODB_URI);

  let admin = await Admin.findOne({ email: ADMIN_EMAIL.trim().toLowerCase() }).select('+sessionHash +lastTotpCounter');
  if (admin) {
    admin.password = ADMIN_PASSWORD; // pre-save hook re-hashes it
    admin.name = ADMIN_NAME || admin.name;
    admin.sessionHash = undefined;
    admin.sessionExpiresAt = undefined;
    admin.lastTotpCounter = undefined;
    await admin.save();
    console.log(`Updated existing admin: ${admin.email}`);
  } else {
    admin = new Admin({
      email: ADMIN_EMAIL.trim().toLowerCase(),
      password: ADMIN_PASSWORD,
      name: ADMIN_NAME || 'Admin',
      role: 'superadmin',
    });
    await admin.save();
    console.log(`Created new admin: ${admin.email}`);
  }

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Admin provisioning failed:', err.name);
  process.exit(1);
});
