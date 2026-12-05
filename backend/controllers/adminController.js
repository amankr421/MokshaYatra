const { Admin } = require('../persistence');
const {
  COOKIE, DEVICE_COOKIE, newSession, newTrustedDevice, cookieOptions, readSessionHash, readTrustedDeviceHash,
  deviceAgent, totpSecret, verifiedCounter,
} = require('../services/adminSession');
const httpError = require('../services/httpError');

const DEVICE_FIELDS = '+trustedDeviceHash +trustedDeviceAgent';
const CLEAR_ACCESS = { sessionHash: '', sessionExpiresAt: '', trustedDeviceHash: '', trustedDeviceAgent: '', trustedDeviceExpiresAt: '' };

function trustedDevice(req, admin) {
  const hash = readTrustedDeviceHash(req);
  const agent = deviceAgent(req);
  return hash && agent && admin.trustedDeviceHash === hash && admin.trustedDeviceAgent === agent &&
    admin.trustedDeviceExpiresAt > new Date();
}

function profile(req, admin) {
  return { id: admin.id, name: admin.name, email: admin.email, role: admin.role,
    twoFactorEnabled: Boolean(totpSecret(process.env.ADMIN_TOTP_SECRET)),
    trustedDeviceUntil: trustedDevice(req, admin) ? admin.trustedDeviceExpiresAt : null };
}

function authenticator(email) {
  const secret = totpSecret(process.env.ADMIN_TOTP_SECRET);
  const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const production = process.env.NODE_ENV === 'production';
  if ((process.env.ADMIN_TOTP_SECRET || production) && (!secret || (production && !configuredEmail))) {
    throw httpError(503, 'Admin authentication is unavailable until an authenticator is configured.');
  }
  if (secret && configuredEmail && configuredEmail !== email) throw httpError(401, 'Invalid admin credentials.');
  return secret;
}

const passwordInput = (value) => typeof value === 'string' && value.length > 0 && Buffer.byteLength(value, 'utf8') <= 72;
const unusedCounter = (counter) => [{ lastTotpCounter: { $exists: false } }, { lastTotpCounter: { $lt: counter } }];

function clearAccess(res) {
  res.clearCookie(COOKIE, cookieOptions());
  res.clearCookie(DEVICE_COOKIE, cookieOptions());
}

async function login(req, res) {
  const { email, password, code, rememberMe, trustDevice } = req.body || {};
  if (typeof email !== 'string' || email.length > 254 || !email.trim() || !passwordInput(password)) {
    throw httpError(400, 'Enter a valid email and password.');
  }
  const normalizedEmail = email.trim().toLowerCase();
  const secret = authenticator(normalizedEmail);
  const admin = await Admin.findOne({ email: normalizedEmail }).select(DEVICE_FIELDS);
  if (!admin || !(await admin.comparePassword(password))) throw httpError(401, 'Invalid admin credentials.');

  const filter = { _id: admin.id, password: admin.password };
  const session = newSession(rememberMe === true);
  const fields = { lastLogin: new Date(), sessionHash: session.hash, sessionExpiresAt: session.expiresAt };
  const isTrusted = trustedDevice(req, admin);
  let newDevice;
  if (secret) {
    if (!code && isTrusted) {
      Object.assign(filter, { trustedDeviceHash: readTrustedDeviceHash(req), trustedDeviceAgent: deviceAgent(req),
        trustedDeviceExpiresAt: { $gt: new Date() } });
    } else {
      const counter = verifiedCounter(secret, code);
      if (counter === null) throw httpError(401, 'Enter a valid authenticator code.');
      filter.$or = unusedCounter(counter);
      fields.lastTotpCounter = counter;
      const agent = deviceAgent(req);
      if (trustDevice === true && agent) {
        newDevice = newTrustedDevice();
        Object.assign(fields, { trustedDeviceHash: newDevice.hash, trustedDeviceAgent: agent, trustedDeviceExpiresAt: newDevice.expiresAt });
      }
    }
  }
  const result = await Admin.updateOne(filter, { $set: fields });
  if (!result.matchedCount) throw httpError(401, 'Use a fresh authenticator code and try again.');
  res.cookie(COOKIE, session.token, { ...cookieOptions(), expires: session.expiresAt });
  if (newDevice) res.cookie(DEVICE_COOKIE, newDevice.token, { ...cookieOptions(), expires: newDevice.expiresAt });
  res.set('Cache-Control', 'no-store').json({ success: true, admin: {
    ...profile(req, admin), ...(newDevice && { trustedDeviceUntil: newDevice.expiresAt }),
  } });
}

const activeSession = (hash) => ({ sessionHash: hash, sessionExpiresAt: { $gt: new Date() } });

async function requireAdminSession(req, res, next) {
  const hash = readSessionHash(req);
  if (!hash) throw httpError(401, 'Admin sign-in required.');
  const admin = await Admin.findOne(activeSession(hash)).select('name email role trustedDeviceHash trustedDeviceAgent trustedDeviceExpiresAt');
  if (!admin) throw httpError(401, 'Admin session expired. Sign in again.');
  req.admin = admin;
  next();
}

async function requireFreshAdmin(req, res, next) {
  const { password, code } = req.body?.auth || {};
  if (!passwordInput(password)) throw httpError(403, 'Enter your current password and authenticator code.');
  const hash = readSessionHash(req);
  const admin = await Admin.findOne({ _id: req.admin.id, ...activeSession(hash) });
  if (!admin) throw httpError(401, 'Admin session expired. Sign in again.');
  if (!(await admin.comparePassword(password))) throw httpError(403, 'Current password or authenticator code is incorrect.');
  const secret = authenticator(admin.email);
  const filter = { _id: admin.id, password: admin.password, ...activeSession(hash) };
  if (secret) {
    const counter = verifiedCounter(secret, code);
    if (counter === null) throw httpError(403, 'Current password or authenticator code is incorrect.');
    const result = await Admin.updateOne({ ...filter, $or: unusedCounter(counter) }, { $set: { lastTotpCounter: counter } });
    if (!result.matchedCount) throw httpError(403, 'Use a fresh authenticator code and try again.');
  }
  req.verifiedAdminFilter = filter;
  next();
}

async function changePassword(req, res) {
  const { newPassword } = req.body;
  const normalized = typeof newPassword === 'string' ? newPassword.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  if (!passwordInput(newPassword) || Array.from(newPassword.trim()).length < 12 ||
      /^(?:password|admin|mokshayatra|qwerty|letmein|welcome|1234567890)+\d*$/.test(normalized) ||
      /^(.)(\1){11,}$/u.test(newPassword)) {
    throw httpError(400, 'Use a unique password of at least 12 characters and at most 72 UTF-8 bytes. A long passphrase works well.');
  }
  if (newPassword === req.body.auth.password) throw httpError(400, 'Choose a different password.');
  const password = await Admin.hashPassword(newPassword);
  const result = await Admin.updateOne(req.verifiedAdminFilter, { $set: { password }, $unset: CLEAR_ACCESS });
  if (!result.matchedCount) throw httpError(401, 'Admin session expired. Sign in again.');
  clearAccess(res);
  res.sendStatus(204);
}

async function revokeAccess(req, res) {
  const result = await Admin.updateOne(req.verifiedAdminFilter, { $unset: CLEAR_ACCESS });
  if (!result.matchedCount) throw httpError(401, 'Admin session expired. Sign in again.');
  clearAccess(res);
  res.sendStatus(204);
}

function me(req, res) {
  res.set('Cache-Control', 'no-store').json({ success: true, admin: profile(req, req.admin) });
}

async function logout(req, res) {
  const hash = readSessionHash(req);
  if (hash) await Admin.updateOne({ sessionHash: hash }, { $unset: { sessionHash: '', sessionExpiresAt: '' } });
  res.clearCookie(COOKIE, cookieOptions()).status(204).end();
}

module.exports = { login, me, logout, requireAdminSession, requireFreshAdmin, changePassword, revokeAccess };
