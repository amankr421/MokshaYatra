function doPost(event) {
  try {
    const body = event?.postData?.contents;
    if (typeof body !== 'string' || body.length > 12000) return recoveryResponse_(false);
    const { timestamp, nonce, payload, signature } = JSON.parse(body);
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isInteger(timestamp) || Math.abs(now - timestamp) > 90 ||
        typeof nonce !== 'string' || !/^[a-f0-9-]{36}$/.test(nonce) ||
        typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature) ||
        typeof payload !== 'string') return recoveryResponse_(false);

    const properties = PropertiesService.getScriptProperties();
    const key = properties.getProperty('RECOVERY_MAIL_SHARED_SECRET');
    if (!/^[a-f0-9]{64}$/.test(key || '')) return recoveryResponse_(false);
    const expected = Utilities.computeHmacSha256Signature(
      'v1.' + timestamp + '.' + nonce + '.' + payload, key, Utilities.Charset.UTF_8
    ).map((byte) => (byte & 255).toString(16).padStart(2, '0')).join('');
    let mismatch = 0;
    for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    if (mismatch) return recoveryResponse_(false);

    const mail = JSON.parse(payload);
    if (typeof mail.email !== 'string' || mail.email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(mail.email) ||
        !['Reset your MokshaYatra password', 'Your MokshaYatra password was changed'].includes(mail.subject) ||
        typeof mail.text !== 'string' || typeof mail.html !== 'string') return recoveryResponse_(false);
    if (!reserveRecoveryNonce_(properties, nonce, timestamp, now) || MailApp.getRemainingDailyQuota() < 1) return recoveryResponse_(false);
    MailApp.sendEmail({ to: mail.email, subject: mail.subject, body: mail.text, htmlBody: mail.html, name: 'MokshaYatra' });
    return recoveryResponse_(true);
  } catch {
    // Never log recovery messages, addresses, reset links or signed requests.
    return recoveryResponse_(false);
  }
}

function reserveRecoveryNonce_(properties, nonce, timestamp, now) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return false;
  try {
    const used = JSON.parse(properties.getProperty('RECOVERY_MAIL_NONCES') || '{}');
    for (const id of Object.keys(used)) {
      if (used[id] < now) delete used[id];
    }
    if (Object.hasOwn(used, nonce) || Object.keys(used).length >= 100) return false;
    used[nonce] = timestamp + 90;
    properties.setProperty('RECOVERY_MAIL_NONCES', JSON.stringify(used));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function recoveryResponse_(accepted) {
  return ContentService.createTextOutput(JSON.stringify({ accepted })).setMimeType(ContentService.MimeType.JSON);
}
