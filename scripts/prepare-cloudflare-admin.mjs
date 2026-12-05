import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(new URL('../backend/package.json', import.meta.url));
const qr = require('qrcode');
const email = (process.argv[2] || '').trim().toLowerCase();
if (!/^[^\s<>"'&@]+@[^\s<>"'&@]+\.[^\s<>"'&@]+$/.test(email)) throw new Error('Provide the new operator email.');
const rotate = process.argv[3] === '--rotate';

function base32(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let result = '';
  let buffer = 0;
  let bits = 0;
  for (const value of bytes) {
    buffer = ((buffer << 8) | value) >>> 0;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += alphabet[(buffer >>> bits) & 31];
    }
  }
  if (bits) result += alphabet[(buffer << (5 - bits)) & 31];
  return result;
}

const folder = rotate ? '.local-demo/cloudflare-admin-rotation' : '.local-demo/cloudflare-admin';
mkdirSync(folder, { recursive: true, mode: 0o700 });
const password = randomBytes(24).toString('base64url');
const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256');
const totp = base32(randomBytes(20));
const id = randomBytes(12).toString('hex');
const operator = { _id: id, email, name: 'Aman Kumar', role: 'superadmin', createdAt: new Date(),
  password: `pbkdf2:100000:${salt.toString('hex')}:${hash.toString('hex')}` };
const payload = JSON.stringify(operator).replaceAll("'", "''");
const uri = `otpauth://totp/MokshaYatra:${encodeURIComponent(email)}?secret=${totp}&issuer=MokshaYatra`;
const svg = await qr.toString(uri, { type: 'svg', width: 230, margin: 4 });

const privateWrite = (name, content) => writeFileSync(join(folder, name), content, { flag: 'wx', mode: 0o600 });
privateWrite('admin-setup.html', `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MokshaYatra Admin Enrollment</title>
<style>body{max-width:38rem;margin:3rem auto;padding:0 1rem;font:1rem/1.6 system-ui;color:#35251c}h1{color:#70251f}code{overflow-wrap:anywhere}</style>
<h1>MokshaYatra Admin Enrollment</h1><p>Keep this local file private.</p><p>Email <code>${email}</code></p><p>Password <code>${password}</code></p>
<p>Scan the QR in your authenticator app. Use its current six-digit code on the admin sign-in page.</p>${svg}<p>Manual setup key <code>${totp}</code></p></html>`);
const cleared = ['sessionHash', 'sessionExpiresAt', 'trustedDeviceHash', 'trustedDeviceExpiresAt', 'trustedDeviceAgent', 'lastTotpCounter'];
const rotationSql = `UPDATE admins SET payload = json_remove(json_set(payload, '$.password', '${operator.password}'), ${cleared.map((field) => `'$.${field}'`).join(', ')}), version = version + 1 WHERE json_extract(payload, '$.email') = '${email}';`;
privateWrite('seed.sql', rotate ? rotationSql : `INSERT INTO admins(id,payload) VALUES ('${id}','${payload}');\n`);
privateWrite('worker-secrets.json', JSON.stringify(rotate ? { ADMIN_TOTP_SECRET: totp }
  : { JWT_SECRET: randomBytes(48).toString('base64url'), ADMIN_EMAIL: email, ADMIN_TOTP_SECRET: totp }));
console.log(`Created private enrollment and deploy files in ${folder}.`);
