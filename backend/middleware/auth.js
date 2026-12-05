const jwt = require('jsonwebtoken');

function signToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '8h', audience: 'customer', algorithm: 'HS256' });
}

// Verifies a Bearer JWT and attaches { id, role } to req.user.
// Does NOT hit the database — cheap, stateless check on every request.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { audience: 'customer', algorithms: ['HS256'] });
    if (decoded.role !== 'user' || typeof decoded.id !== 'string' || !/^[a-f0-9]{24}$/i.test(decoded.id)) {
      return res.status(401).json({ success: false, message: 'Invalid customer session' });
    }
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
}

function optionalAuth(req, res, next) {
  if (!req.headers.authorization) return next();
  return requireAuth(req, res, next);
}

module.exports = { signToken, requireAuth, optionalAuth };
