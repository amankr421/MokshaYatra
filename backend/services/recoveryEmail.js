const httpError = require('./httpError');
const { createHmac } = require('node:crypto');

function recoveryMailConfig() {
  const { RECOVERY_MAIL_WEB_APP_URL: endpoint, RECOVERY_MAIL_SHARED_SECRET: key, PASSWORD_RECOVERY_ORIGIN: origin, CLIENT_URL } = process.env;
  let url;
  try { url = new URL(origin); } catch { /* Configuration is incomplete. */ }
  const invalid = [
    !/^[a-f0-9]{64}$/.test(key || '') && 'RECOVERY_MAIL_SHARED_SECRET',
    !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint || '') && 'RECOVERY_MAIL_WEB_APP_URL',
    (url?.protocol !== 'https:' || url.origin !== origin || !CLIENT_URL?.split(',').map((item) => item.trim()).includes(origin)) && 'PASSWORD_RECOVERY_ORIGIN',
  ].filter(Boolean);
  if (invalid.length) {
    console.warn('Invalid recovery mail configuration', invalid.join(', '));
    throw httpError(503, 'Password recovery email is currently unavailable. Please try again later or contact MokshaYatra.');
  }
  return { key, endpoint, origin };
}

async function sendMail(config, email, subject, message, action) {
  const text = ['MokshaYatra', subject, ...message, ...(action ? [action] : []), 'MokshaYatra · Gaya Ji'].join('\n\n');
  const html = `<div style="font-family:Arial,sans-serif;background:#f8f0df;padding:24px;color:#3e241f">
    <div style="max-width:520px;margin:auto;background:#fffaf0;border:1px solid #dec8ab;border-radius:12px;overflow:hidden">
      <div style="padding:16px 24px;background:#702119;color:#fff1d5;font-size:22px">MokshaYatra</div>
      <div style="padding:24px"><h1 style="font-size:24px;margin-top:0;color:#702119">${subject}</h1>
        ${message.map((line) => `<p style="line-height:1.6">${line}</p>`).join('')}
        ${action ? `<p><a href="${action}" style="display:inline-block;background:#702119;color:#fff1d5;border-radius:6px;padding:12px 18px;text-decoration:none">Reset password</a></p>` : ''}
        <p style="font-size:13px;color:#685148">MokshaYatra · Gaya Ji</p>
      </div>
    </div>
  </div>`;
  const payload = JSON.stringify({ email, subject, text, html });
  const timestamp = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomUUID();
  const signature = createHmac('sha256', config.key).update(`v1.${timestamp}.${nonce}.${payload}`).digest('hex');
  const signal = AbortSignal.timeout(15000);
  let response = await fetch(config.endpoint, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ timestamp, nonce, payload, signature }),
    signal,
  });
  // Apps Script ContentService serves the result at a one-time Google URL.
  // Fetch that response with a fresh GET so the signed body never follows a redirect.
  if (response.status === 302 || response.status === 303) {
    const location = response.headers.get('Location');
    await response.body?.cancel().catch(() => {});
    if (!location) return false;
    const target = new URL(location);
    if (target.origin !== 'https://script.googleusercontent.com' || target.pathname !== '/macros/echo' ||
        target.username || target.password || target.hash) return false;
    response = await fetch(target, { redirect: 'manual', signal });
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    return false;
  }
  const receipt = await response.json();
  return receipt?.accepted === true;
}

function sendResetLink(config, email, token) {
  return sendMail(config, email, 'Reset your MokshaYatra password', [
    'We received a request to reset the password for your MokshaYatra account.',
    'This link expires in 15 minutes and can be used once. If you did not request it, you can ignore this email.',
  ], `${config.origin}/reset-password#token=${token}`);
}

function sendPasswordChanged(config, email) {
  return sendMail(config, email, 'Your MokshaYatra password was changed', [
    'Your customer account password has been changed. Your previous sessions have been signed out.',
    'If you did not make this change, visit the MokshaYatra sign-in page to reset your password again and contact our support team.',
  ]);
}

module.exports = { recoveryMailConfig, sendResetLink, sendPasswordChanged };
