const { createHash, createHmac, randomBytes, timingSafeEqual } = require('crypto');

const COOKIE = 'mokshayatra_admin_session';
const SESSION_MS = 4 * 60 * 60 * 1000;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function sessionHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

function newSession() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: sessionHash(token), expiresAt: new Date(Date.now() + SESSION_MS) };
}

function cookieOptions() {
  return { path: '/api', httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production' };
}

function readSessionHash(req) {
  const value = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(COOKIE + '='));
  const token = value?.slice(COOKIE.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? sessionHash(token) : null;
}

function totpSecret(value) {
  const clean = value?.trim().toUpperCase();
  if (!clean || !/^[A-Z2-7]{32,128}$/.test(clean)) return null;
  const bytes = [];
  let bits = 0;
  let buffer = 0;
  for (const char of clean) {
    buffer = (buffer << 5) | BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }
  return Buffer.from(bytes);
}

function verifiedCounter(secret, code, now = Date.now()) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const step = Math.floor(now / 30000);
  for (const counter of [step, step - 1, step + 1]) {
    const input = Buffer.alloc(8);
    input.writeBigUInt64BE(BigInt(counter));
    const hash = createHmac('sha1', secret).update(input).digest();
    const offset = hash[hash.length - 1] & 15;
    const expected = String((hash.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
    if (timingSafeEqual(Buffer.from(code), Buffer.from(expected))) return counter;
  }
  return null;
}

module.exports = { COOKIE, newSession, cookieOptions, readSessionHash, totpSecret, verifiedCounter };
