const request = require('supertest');
const app = require('../server');

// NOTE on budget: authLimiter (Phase 11) allows 10 requests/15min across
// /api/auth/register, /api/auth/login, and /api/admin/login combined,
// shared within this file's app instance. This file intentionally uses
// only 8 of those 10 slots so every test below reflects real
// route/validation behavior, not an accidental 429. Rate-limit behavior
// itself is tested in isolation in rateLimiting.test.js (separate file =
// separate module registry = a fresh, unused limiter).

describe('POST /api/auth/register', () => {
  test('missing fields -> fails before/at DB layer, never 200/201', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'test@test.com' });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  test('NoSQL injection payload (object instead of string) -> clean 400, not 500 (Phase 11)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: { $ne: null }, password: 'x', firstName: 'a', lastName: 'b', phone: '123' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/must be a string/);
  });
});

describe('POST /api/auth/login', () => {
  test('missing fields -> rejected, never 200', async () => {
    const res = await request(app).post('/api/auth/login').send({});
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  test('NoSQL injection payload -> clean 400 (Phase 11)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/must be a string/);
  });

  test('well-formed but wrong credentials -> fails at DB layer, not a bypass', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'nobody@test.com', password: 'wrong' });
    // No real Mongo here -> DB-layer 500, but critically NOT 200 (which
    // would mean an auth bypass).
    expect(res.status).not.toBe(200);
  });
});

describe('GET /api/auth/me', () => {
  test('no token -> 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/admin/login', () => {
  test('missing fields -> rejected', async () => {
    const res = await request(app).post('/api/admin/login').send({});
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  test('NoSQL injection payload -> clean 400 (Phase 11)', async () => {
    const res = await request(app)
      .post('/api/admin/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
  });
});
