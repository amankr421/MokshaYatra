const request = require('supertest');
const app = require('../server');
const { aiClient } = require('../services/aiServiceClient');

// AI service is deliberately NOT running for these tests — proves the
// Node backend degrades gracefully (Phase 10) instead of hanging or 500ing
// when the Python service is unreachable.
describe('AI service proxy (AI service not running)', () => {
  beforeEach(() => {
    jest.spyOn(aiClient, 'post').mockRejectedValue(Object.assign(new Error('Connection refused'), { code: 'ECONNREFUSED' }));
  });

  afterEach(() => jest.restoreAllMocks());
  test('POST /api/chat -> clean 503, not a crash or hang', async () => {
    const res = await request(app).post('/api/chat').send({ message: 'Pind Daan kya hai?', history: [] });
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
  });

  test('POST /api/recommend -> clean 503', async () => {
    const res = await request(app).post('/api/recommend').send({ budget: 10000 });
    expect(res.status).toBe(503);
  });
});
