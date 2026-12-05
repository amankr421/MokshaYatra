const request = require('supertest');
const { createHmac, randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const app = require('../server');
const connectDB = require('../config/db');
const Admin = require('../models/Admin');

const port = Number(process.env.MOKSHAYATRA_TEST_MONGO_PORT);
const integration = port ? describe : describe.skip;
const origin = 'http://localhost:5173';
const email = 'operator-security@example.test';
const initialPassword = 'Fixture old passphrase plus one';
const newPassword = 'Fixture new passphrase plus two';
const agent = 'Fixture personal browser/1.0';
const day = 86400000;

function totp() {
  const value = Buffer.alloc(8);
  value.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', '12345678901234567890').update(value).digest();
  return String((digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}

integration('admin security on an isolated database', () => {
  const database = 'mokshayatra_admin_test_' + randomUUID().replaceAll('-', '');

  beforeAll(async () => {
    process.env.MONGODB_URI = `mongodb://127.0.0.1:${port}/${database}`;
    process.env.ADMIN_TOTP_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    process.env.ADMIN_EMAIL = email;
    await connectDB();
    await Admin.create({ email, name: 'Fixture Operator', password: initialPassword });
  });

  afterAll(async () => {
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  test('requires TOTP on untrusted devices and fresh authentication for sensitive changes', async () => {
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start);
    const call = (method, path, cookies = '', userAgent = agent) => request(app)[method](path)
      .set({ Origin: origin, 'User-Agent': userAgent, Cookie: cookies });
    const login = (data, cookies, userAgent) => call('post', '/api/admin/login', cookies, userAgent)
      .send({ email, password: initialPassword, ...data });
    const getCookie = (response, type) => response.headers['set-cookie'].find((header) => header.startsWith(type + '='));
    const sessionName = 'mokshayatra_admin_session';
    const deviceName = 'mokshayatra_trusted_device';
    const lifetime = (cookie) => Date.parse(/Expires=([^;]+)/.exec(cookie)[1]) - Date.now();
    try {
      expect((await login({ trustDevice: true })).status).toBe(401);
      const first = await login({ code: totp(), trustDevice: true });
      expect(first.status).toBe(200);
      const firstSession = getCookie(first, sessionName);
      const deviceCookie = getCookie(first, deviceName);
      expect(lifetime(firstSession)).toBeGreaterThan(day - 1000);
      expect(lifetime(firstSession)).toBeLessThanOrEqual(day);
      expect(lifetime(deviceCookie)).toBeGreaterThan(7 * day - 1000);
      for (const header of [firstSession, deviceCookie]) expect(header).toMatch(/HttpOnly; SameSite=Strict/);
      const device = deviceCookie.split(';')[0];
      const firstAccess = firstSession.split(';')[0];
      expect((await call('post', '/api/admin/logout', firstAccess)).status).toBe(204);
      expect((await call('get', '/api/admin/me', firstAccess)).status).toBe(401);
      expect((await login({}, device, 'Different browser/1')).status).toBe(401);
      const returning = await login({ rememberMe: true, trustDevice: true }, device);
      expect(returning.status).toBe(200);
      const remembered = getCookie(returning, sessionName);
      expect(lifetime(remembered)).toBeGreaterThan(7 * day - 1000);
      expect(lifetime(remembered)).toBeLessThanOrEqual(7 * day);
      expect(getCookie(returning, deviceName)).toBeUndefined();
      const access = `${remembered.split(';')[0]}; ${device}`;
      expect((await call('get', '/api/admin/me', access)).body.admin.trustedDeviceUntil).toBeTruthy();
      await Admin.updateOne({ email }, { $set: { trustedDeviceExpiresAt: new Date(start - day) } });
      expect((await login({}, device)).status).toBe(401);

      const paymentSettings = () => call('put', '/api/bookings/payment-settings', access);
      expect((await paymentSettings().send({ mode: 'demo', auth: { password: initialPassword } })).status).toBe(403);
      clock.mockReturnValue(start + 30000);
      const auth = { password: initialPassword, code: totp() };
      expect((await paymentSettings().send({ mode: 'demo', auth })).status).toBe(200);
      expect((await paymentSettings().send({ mode: 'disabled', auth })).status).toBe(403);

      const change = () => call('post', '/api/admin/password', access);
      expect((await change().send({ newPassword })).status).toBe(403);
      clock.mockReturnValue(start + 60000);
      expect((await change().send({ newPassword, auth: { password: initialPassword, code: totp() } })).status).toBe(204);
      expect((await call('get', '/api/admin/me', access)).status).toBe(401);
      expect((await login({}, device)).status).toBe(401);
      expect((await login({ password: newPassword }, device)).status).toBe(401);
      clock.mockReturnValue(start + 90000);
      const signedIn = await login({ password: newPassword, code: totp() });
      expect(signedIn.status).toBe(200);
      const newAccess = getCookie(signedIn, sessionName).split(';')[0];
      expect((await call('post', '/api/admin/revoke-access', newAccess).send({})).status).toBe(403);
      clock.mockReturnValue(start + 120000);
      expect((await call('post', '/api/admin/revoke-access', newAccess).send({ auth: { password: newPassword, code: totp() } })).status).toBe(204);
      expect((await call('get', '/api/admin/me', newAccess)).status).toBe(401);
    } finally {
      clock.mockRestore();
    }
  });
});
