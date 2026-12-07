const { database, defer } = require('../d1/context');
const { User } = require('../d1/models');
const { countRequest } = require('../d1/rateLimits');
const { recoveryMailConfig, sendResetLink, sendPasswordChanged } = require('../services/recoveryEmail');
const httpError = require('../services/httpError');

const windowMs = 15 * 60 * 1000;
const genericMessage = 'If an account matches that email and the request can be processed, you’ll receive a reset link. Check your inbox and spam folder.';
const invalidLink = () => httpError(400, 'This reset link is invalid or expired. Request a new link.');
const digest = async (token) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))).toString('hex');

async function issueReset(config, email) {
  const db = database();
  const user = await db.prepare(`SELECT id, coalesce(json_extract(payload, '$.passwordSession'), '') AS password_session
    FROM users WHERE json_extract(payload, '$.email') = ?`).bind(email).first();
  if (!user) return;

  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const hash = await digest(token);
  const { meta } = await db.prepare(`INSERT INTO customer_password_resets(user_id, token_hash, expires_at)
    SELECT id, ?, unixepoch() + 900 FROM users
    WHERE id = ? AND coalesce(json_extract(payload, '$.passwordSession'), '') = ?
    ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at`)
    .bind(hash, user.id, user.password_session).run();
  if (!meta.changes) return;

  if (await sendResetLink(config, email, token).catch(() => false)) return;
  console.warn('Customer recovery email delivery failed');
  await db.prepare('DELETE FROM customer_password_resets WHERE token_hash = ?').bind(hash).run();
}

async function requestReset(req, res) {
  const rawEmail = req.body?.email;
  if (typeof rawEmail !== 'string' || rawEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail.trim())) {
    throw httpError(400, 'Enter a valid email address.');
  }
  const config = recoveryMailConfig();
  const email = rawEmail.trim().toLowerCase();
  const { hits } = await countRequest('recoveryRequestAccount', email, windowMs);
  if (hits <= 3) {
    defer(issueReset(config, email).catch(() => { console.error('Customer recovery request failed'); }));
  }
  return res.status(202).json({ success: true, message: genericMessage });
}

async function resetPassword(req, res) {
  const { token, password } = req.body || {};
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw invalidLink();
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    throw httpError(400, 'Use at least 8 characters and no more than 72 UTF-8 bytes.');
  }
  const config = recoveryMailConfig();
  const db = database();
  const hash = await digest(token);
  const reset = await db.prepare('SELECT user_id FROM customer_password_resets WHERE token_hash = ? AND expires_at > unixepoch()').bind(hash).first();
  if (!reset) throw invalidLink();
  const { hits, retryAfter } = await countRequest('recoverySubmitAccount', reset.user_id, windowMs);
  if (hits > 6) {
    res.set('Retry-After', String(retryAfter));
    throw httpError(429, 'Too many attempts. Please try again in a few minutes.');
  }

  const passwordHash = await User.hashPassword(password);
  const [updated] = await db.batch([
    db.prepare(`UPDATE users SET payload = json_set(payload, '$.password', ?, '$.passwordSession', ?), version = version + 1
      WHERE id = ? AND EXISTS (
        SELECT 1 FROM customer_password_resets WHERE user_id = users.id AND token_hash = ? AND expires_at > unixepoch()
      ) RETURNING json_extract(payload, '$.email') AS email`).bind(passwordHash, crypto.randomUUID(), reset.user_id, hash),
    db.prepare('DELETE FROM customer_password_resets WHERE token_hash = ?').bind(hash),
  ]);
  const customer = updated.results[0];
  if (!customer) throw invalidLink();
  defer(sendPasswordChanged(config, customer.email).catch(() => false).then((sent) => {
    if (!sent) console.warn('Customer password change confirmation email delivery failed');
  }));
  return res.json({ success: true, message: 'Your password was changed. Sign in with your new password.' });
}

module.exports = { requestReset, resetPassword };
