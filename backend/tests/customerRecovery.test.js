const { DatabaseSync } = require('node:sqlite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash, createHmac } = require('node:crypto');
const { runInNewContext } = require('node:vm');
const express = require('express');
const request = require('supertest');

global.MOKSHAYATRA_D1 = true;
const auth = require('../routes/auth');
const { databaseContext, executionContext } = require('../d1/context');
const { User } = require('../d1/models');
const { errorHandler } = require('../middleware/errorHandler');
const { signToken } = require('../middleware/auth');
delete global.MOKSHAYATRA_D1;

const existingId = '123456789012345678901234';
const email = 'customer@example.com';
const oldPassword = 'Existing-passphrase';
const newPassword = 'Updated-passphrase';
const requestPath = '/api/auth/forgot-password';
const resetPath = '/api/auth/reset-password';
const secret = 'ab'.repeat(32);
const endpoint = 'https://script.google.com/macros/s/test-deployment/exec';
const envKeys = ['RECOVERY_MAIL_WEB_APP_URL', 'RECOVERY_MAIL_SHARED_SECRET', 'PASSWORD_RECOVERY_ORIGIN', 'CLIENT_URL', 'JWT_SECRET'];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
let sqlite, app, pending, mail;

function migrate(file) {
  sqlite.exec(readFileSync(join(__dirname, '..', 'd1', 'migrations', file), 'utf8'));
}

function fixtureDb() {
  return {
    prepare(sql) {
      return { bind: (...args) => ({
        first: async () => sqlite.prepare(sql).get(...args),
        all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
        run: async () => ({ meta: sqlite.prepare(sql).run(...args) }),
        execute: () => ({ results: sqlite.prepare(sql).all(...args) }),
      }) };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((statement) => statement.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

beforeEach(async () => {
  Object.assign(process.env, {
    RECOVERY_MAIL_WEB_APP_URL: endpoint,
    RECOVERY_MAIL_SHARED_SECRET: secret,
    PASSWORD_RECOVERY_ORIGIN: 'https://mokshayatra.pages.dev',
    CLIENT_URL: 'https://mokshayatra.pages.dev,https://example.com',
    JWT_SECRET: 'test-only-customer-auth-secret-0123456789',
  });
  sqlite = new DatabaseSync(':memory:');
  migrate('0001_initial.sql');
  sqlite.prepare('INSERT INTO users(id, payload) VALUES (?, ?)').run(existingId, JSON.stringify({
    email, firstName: 'Test', lastName: 'Traveller', phone: '9876543210', password: await User.hashPassword(oldPassword),
  }));
  migrate('0005_customer_password_resets.sql');
  pending = [];
  const db = fixtureDb();
  app = express();
  app.use(express.json(), (_req, _res, next) => executionContext.run({ waitUntil: (promise) => pending.push(promise) },
    () => databaseContext.run(db, next)));
  app.use('/api/auth', auth);
  app.use(errorHandler);
  mail = jest.spyOn(global, 'fetch').mockImplementation(async () => Response.json({ accepted: true }));
});

afterEach(async () => {
  await Promise.all(pending);
  sqlite.close();
  jest.restoreAllMocks();
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

const requestLink = (address = email, ip = '192.0.2.5') => request(app).post(requestPath).set('CF-Connecting-IP', ip).send({ email: address });
const reset = (token, password = newPassword) => request(app).post(resetPath).send({ token, password });
const account = (token) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
const login = (password) => request(app).post('/api/auth/login').send({ email, password });
const lastMail = () => JSON.parse(JSON.parse(mail.mock.calls.at(-1)[1].body).payload);
const emailedToken = () => lastMail().text.match(/https:\/\/mokshayatra\.pages\.dev\/reset-password#token=([\w-]{43})/)[1];

async function issueLink() {
  expect((await requestLink()).status).toBe(202);
  await Promise.all(pending);
  return emailedToken();
}

test('migration preserves the customer and both email addresses receive the same response', async () => {
  const unknown = await requestLink('absent@example.com');
  const known = await requestLink(' CUSTOMER@example.com ');
  await Promise.all(pending);
  expect(known.status).toBe(202);
  expect(unknown.status).toBe(known.status);
  expect(unknown.body).toEqual(known.body);
  expect(mail).toHaveBeenCalledTimes(1);
  expect(mail.mock.calls[0][0]).toBe(endpoint);
  expect(lastMail()).toMatchObject({ email });
  const row = sqlite.prepare('SELECT * FROM customer_password_resets').get();
  expect(row.token_hash).toBe(createHash('sha256').update(emailedToken()).digest('hex'));
  expect(row.expires_at - Math.floor(Date.now() / 1000)).toBeGreaterThanOrEqual(898);
  expect(row.expires_at - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(900);
  expect((await login(oldPassword)).status).toBe(200);
});

test('rejects invalid, expired and superseded links', async () => {
  expect((await reset('bad-token')).status).toBe(400);
  expect((await reset('a'.repeat(43))).status).toBe(400);
  const expired = await issueLink();
  sqlite.exec('UPDATE customer_password_resets SET expires_at = unixepoch()');
  expect((await reset(expired)).status).toBe(400);
  const superseded = await issueLink();
  const newest = await issueLink();
  expect(newest).not.toBe(superseded);
  expect((await reset(superseded)).status).toBe(400);
  expect((await reset(newest)).status).toBe(200);
});

test('only one concurrent reset succeeds, preserves customer fields and revokes pre-reset sessions', async () => {
  const legacy = signToken({ id: existingId, role: 'user' });
  const original = await login(oldPassword);
  expect((await account(legacy)).status).toBe(200);
  const token = await issueLink();
  const attempts = await Promise.all([reset(token), reset(token)]);
  expect(attempts.map((result) => result.status).sort()).toEqual([200, 400]);
  expect((await reset(token)).status).toBe(400);
  expect((await account(legacy)).status).toBe(401);
  expect((await account(original.body.token)).status).toBe(401);
  expect((await login(oldPassword)).status).toBe(401);
  const current = await login(newPassword);
  expect(current.status).toBe(200);
  expect((await account(current.body.token)).body.user).toMatchObject({ id: existingId, email, phone: '9876543210' });
  expect(sqlite.prepare('SELECT count(*) AS total FROM customer_password_resets').get().total).toBe(0);
  await Promise.all(pending);
  expect(mail).toHaveBeenCalledTimes(2);
  expect(lastMail().subject).toBe('Your MokshaYatra password was changed');
  expect(lastMail().text).not.toContain(token);
});

test('counts requests per IP and normalized account, including concurrent requests', async () => {
  const responses = await Promise.all(Array.from({ length: 5 }, (_, i) => requestLink(i % 2 ? email.toUpperCase() : email, `192.0.2.${i + 10}`)));
  expect(responses.every(({ status }) => status === 202)).toBe(true);
  await Promise.all(pending);
  expect(mail).toHaveBeenCalledTimes(3);
  expect(sqlite.prepare('SELECT count(*) AS total FROM customer_password_resets').get().total).toBe(1);
  for (let i = 0; i < 8; i++) expect((await requestLink(`unknown${i}@example.com`)).status).toBe(202);
  const limited = await requestLink();
  expect(limited.status).toBe(429);
  expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
});

test('missing credentials return an honest, uniform 503 without queuing mail', async () => {
  delete process.env.RECOVERY_MAIL_SHARED_SECRET;
  const known = await requestLink();
  const unknown = await requestLink('absent@example.com');
  expect(known.status).toBe(503);
  expect(unknown.status).toBe(503);
  expect(known.body.message).toBe(unknown.body.message);
  expect(known.body.message).toMatch(/currently unavailable/);
  expect(mail).not.toHaveBeenCalled();
});

test('provider rejection revokes the undelivered token and keeps public responses uniform', async () => {
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  mail.mockResolvedValueOnce(new Response('Provider detail must stay private', { status: 403 }));
  const known = await requestLink();
  const unknown = await requestLink('absent@example.com');
  await Promise.all(pending);
  expect(known.status).toBe(202);
  expect(known.body).toEqual(unknown.body);
  expect(warning).toHaveBeenCalledWith('Customer recovery email delivery failed');
  expect((await reset(emailedToken())).status).toBe(400);
});

test('a failed change notification does not undo a committed password change', async () => {
  const token = await issueLink();
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  mail.mockRejectedValueOnce(new Error('Transport error'));
  expect((await reset(token)).status).toBe(200);
  await Promise.all(pending);
  expect(warning).toHaveBeenCalledWith('Customer password change confirmation email delivery failed');
  expect((await login(newPassword)).status).toBe(200);
});

test('retrieves only the Google ContentService response via GET', async () => {
  const redirect = 'https://script.googleusercontent.com/macros/echo?user_content_key=fixture';
  mail.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: redirect } }));
  expect((await requestLink()).status).toBe(202);
  await Promise.all(pending);
  const [target, options] = mail.mock.calls[1];
  expect(target.href).toBe(redirect);
  expect(options.body).toBeUndefined();
  expect(options.headers).toBeUndefined();
});

test('rejects redirects outside Google and discards the unsent reset link', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mail.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: 'https://example.com/macros/echo' } }));
  expect((await requestLink()).status).toBe(202);
  await Promise.all(pending);
  expect(mail).toHaveBeenCalledTimes(1);
  expect((await reset(emailedToken())).status).toBe(400);
});

test('the Apps Script relay rejects forged, stale and replayed requests and handles quota failure', async () => {
  const sent = jest.fn();
  const quota = jest.fn().mockReturnValue(1);
  const state = new Map([['RECOVERY_MAIL_SHARED_SECRET', secret]]);
  const relay = runInNewContext(readFileSync(join(__dirname, '../../scripts/apps-script/recovery-mail.gs'), 'utf8') + '\n;doPost', {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key) => state.get(key), setProperty: (key, value) => state.set(key, value) }) },
    Utilities: { Charset: { UTF_8: 'utf8' }, computeHmacSha256Signature: (value, key) => [...createHmac('sha256', key).update(value).digest()] },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    MailApp: { getRemainingDailyQuota: quota, sendEmail: sent },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (content) => ({ setMimeType: () => JSON.parse(content) }) },
  });
  await issueLink();
  const signed = JSON.parse(mail.mock.calls[0][1].body);
  const submit = (body) => relay({ postData: { contents: JSON.stringify(body) } }).accepted;
  expect(submit({ ...signed, payload: signed.payload.replace(email, 'other@example.com') })).toBe(false);
  const stale = { ...signed, timestamp: signed.timestamp - 100 };
  stale.signature = createHmac('sha256', secret).update(`v1.${stale.timestamp}.${stale.nonce}.${stale.payload}`).digest('hex');
  expect(submit(stale)).toBe(false);
  expect(submit(signed)).toBe(true);
  expect(submit(signed)).toBe(false);
  expect(sent).toHaveBeenCalledTimes(1);
  expect(sent).toHaveBeenCalledWith(expect.objectContaining({ to: email, name: 'MokshaYatra' }));
  quota.mockReturnValue(0);
  await issueLink();
  expect(submit(JSON.parse(mail.mock.calls.at(-1)[1].body))).toBe(false);
  expect(sent).toHaveBeenCalledTimes(1);
});
