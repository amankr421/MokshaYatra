const jwt = require('jsonwebtoken');
const onWorker = typeof MOKSHAYATRA_D1 !== 'undefined' && MOKSHAYATRA_D1;
const storage = onWorker ? require('../d1/context') : null;

function signToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '8h', audience: 'customer', algorithm: 'HS256' });
}

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, { audience: 'customer', algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
  if (decoded.role !== 'user' || typeof decoded.id !== 'string' || !/^[a-f0-9]{24}$/i.test(decoded.id)) {
    return res.status(401).json({ success: false, message: 'Invalid customer session' });
  }
  if (storage) {
    // Tokens issued before the first reset have no password session claim.
    try {
      const account = await storage.database().prepare("SELECT json_extract(payload, '$.passwordSession') AS stamp FROM users WHERE id = ?")
        .bind(decoded.id).first();
      if (!account || (account.stamp ?? '') !== (decoded.passwordSession ?? '')) {
        return res.status(401).json({ success: false, message: 'Session ended. Please sign in again.' });
      }
    } catch (error) {
      return next(error);
    }
  }
  req.user = decoded;
  return next();
}

function optionalAuth(req, res, next) {
  if (!req.headers.authorization) return next();
  return requireAuth(req, res, next);
}

module.exports = { signToken, requireAuth, optionalAuth };
