const request = require('supertest');
const app = require('../server');
const { signToken } = require('../middleware/auth');

describe('booking API boundaries', () => {
  test('rejects guest booking before touching the database', async () => {
    const res = await request(app).post('/api/bookings').send({});
    expect(res.status).toBe(401);
  });

  test('keeps a booking detail private when only the reference is known', async () => {
    const res = await request(app).get('/api/bookings/MY-SOME-BOOKING');
    expect(res.status).toBe(401);
  });

  test('requires an admin session to list bookings and review transfers', async () => {
    const token = signToken({ id: '507f1f77bcf86cd799439011', role: 'user' });
    const res = await request(app).get('/api/bookings/all').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
    const review = await request(app).patch('/api/bookings/MY-TEST/transfers/SOME-TRANSFER').send({ decision: 'approved' });
    expect(review.status).toBe(401);
  });

  test('rejects a transfer submitted using only the public reference', async () => {
    const res = await request(app).post('/api/bookings/MY-SOME-BOOKING/transfers')
      .send({ reference: '123456789012', amountPaise: 500000 });
    expect(res.status).toBe(401);
  });
});
