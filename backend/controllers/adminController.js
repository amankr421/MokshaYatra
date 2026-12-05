const { Admin } = require('../persistence');
const { COOKIE, newSession, cookieOptions, readSessionHash, totpSecret, verifiedCounter } = require('../services/adminSession');
const httpError = require('../services/httpError');

function profile(admin) {
  return { id: admin.id, name: admin.name, email: admin.email, role: admin.role };
}

async function login(req, res) {
  const { email, password, code } = req.body || {};
  if (typeof email !== 'string' || email.length > 254 || typeof password !== 'string' ||
      Buffer.byteLength(password, 'utf8') > 72 || !email.trim() || !password) {
    throw httpError(400, 'Enter a valid email and password.');
  }
  const secret = totpSecret(process.env.ADMIN_TOTP_SECRET);
  const production = process.env.NODE_ENV === 'production';
  const operatorEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if ((process.env.ADMIN_TOTP_SECRET || production) && (!secret || (production && !operatorEmail))) {
    throw httpError(503, 'Admin sign-in is unavailable until an authenticator is configured.');
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (secret && operatorEmail && operatorEmail !== normalizedEmail) throw httpError(401, 'Invalid admin credentials.');
  const admin = await Admin.findOne({ email: normalizedEmail });
  if (!admin || !(await admin.comparePassword(password))) throw httpError(401, 'Invalid admin credentials.');

  const filter = { _id: admin.id, password: admin.password };
  const session = newSession();
  const fields = { lastLogin: new Date(), sessionHash: session.hash, sessionExpiresAt: session.expiresAt };
  if (secret) {
    const counter = verifiedCounter(secret, code);
    if (counter === null) throw httpError(401, 'Enter a valid authenticator code.');
    filter.$or = [{ lastTotpCounter: { $exists: false } }, { lastTotpCounter: { $lt: counter } }];
    fields.lastTotpCounter = counter;
  }
  const result = await Admin.updateOne(filter, { $set: fields });
  if (!result.matchedCount) throw httpError(401, 'Use a fresh authenticator code and try again.');
  res.cookie(COOKIE, session.token, { ...cookieOptions(), expires: session.expiresAt });
  res.set('Cache-Control', 'no-store').json({ success: true, admin: profile(admin) });
}

async function requireAdminSession(req, res, next) {
  const hash = readSessionHash(req);
  if (!hash) throw httpError(401, 'Admin sign-in required.');
  const admin = await Admin.findOne({ sessionHash: hash, sessionExpiresAt: { $gt: new Date() } }).select('name email role');
  if (!admin) throw httpError(401, 'Admin session expired. Sign in again.');
  req.admin = admin;
  next();
}

function me(req, res) {
  res.set('Cache-Control', 'no-store').json({ success: true, admin: profile(req.admin) });
}

async function logout(req, res) {
  const hash = readSessionHash(req);
  if (hash) await Admin.updateOne({ sessionHash: hash }, { $unset: { sessionHash: '', sessionExpiresAt: '' } });
  res.clearCookie(COOKIE, cookieOptions()).status(204).end();
}

module.exports = { login, me, logout, requireAdminSession };
