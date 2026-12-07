const { User } = require('../persistence');
const { signToken } = require('../middleware/auth');
const httpError = require('../services/httpError');

// POST /api/auth/register
async function register(req, res) {
  const { firstName, lastName, email, phone, password } = req.body || {};
  if (typeof firstName !== 'string' || !firstName.trim() || firstName.trim().length > 80 ||
      typeof lastName !== 'string' || !lastName.trim() || lastName.trim().length > 80 ||
      typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof phone !== 'string' || !/^(?:\+91)?[6-9]\d{9}$/.test(phone.trim().replace(/[\s()-]/g, '')) ||
      typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    throw httpError(400, 'Enter a valid name, email and mobile number, and use a password of at least 8 characters (maximum 72 UTF-8 bytes).');
  }

  const existing = await User.findOne({ email: email.trim().toLowerCase() });
  if (existing) {
    const err = new Error('An account with this email already exists.');
    err.statusCode = 409;
    err.expose = true;
    throw err;
  }

  const user = new User({ firstName, lastName, email, phone: phone.trim().replace(/[\s()-]/g, ''), password });
  await user.save();

  res.status(201).json({ success: true, message: 'Account created. Sign in to continue.' });
}

// POST /api/auth/login
async function login(req, res) {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || !email.trim() || email.length > 254 ||
      typeof password !== 'string' || !password || Buffer.byteLength(password, 'utf8') > 72) {
    throw httpError(400, 'Enter a valid email and password.');
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user || !(await user.comparePassword(password || ''))) {
    const err = new Error('Invalid email or password.');
    err.statusCode = 401;
    err.expose = true;
    throw err;
  }

  const token = signToken({ id: user._id, role: 'user', passwordSession: user.passwordSession });
  res.json({ success: true, token, user: user.toSafeObject() });
}

// GET /api/auth/me — requires requireAuth middleware
async function me(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }
  res.json({ success: true, user: user.toSafeObject() });
}

module.exports = { register, login, me };
