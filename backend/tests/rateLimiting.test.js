const request = require('supertest');
const app = require('../server'); // fresh module registry -> fresh, unused rate limiter

describe('Rate limiting on auth routes (Phase 11)', () => {
  test('the 11th login attempt within the window gets 429', async () => {
    let lastStatus;
    for (let i = 0; i < 11; i++) {
      const res = await request(app).post('/api/auth/login').send({ email: 'x@x.com', password: 'wrong' });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  }, 15000);
});
