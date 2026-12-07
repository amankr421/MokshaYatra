const { DatabaseSync } = require('node:sqlite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { randomUUID } = require('node:crypto');
const express = require('express');
const request = require('supertest');

global.MOKSHAYATRA_D1 = true;
const { customer, admin } = require('../routes/notifications');
const { signToken } = require('../middleware/auth');
const { databaseContext } = require('../d1/context');
const { runCampaigns, runReminders, deliverCampaign } = require('../d1/notifications');
const { newSession, COOKIE } = require('../services/adminSession');
const { errorHandler } = require('../middleware/errorHandler');
delete global.MOKSHAYATRA_D1;

const alice = '100000000000000000000001';
const bob = '100000000000000000000002';
const fixtureAdmin = '100000000000000000000003';
const base = '/api/notifications';
const control = '/api/admin/notifications';
const oldSession = process.env.JWT_SECRET;
let sqlite, db, app, session;

function migration(name) {
  sqlite.exec(readFileSync(join(__dirname, '../d1/migrations', name), 'utf8'));
}

function fixtureDatabase() {
  return {
    prepare(sql) {
      const statement = (...args) => ({
        first: async () => sqlite.prepare(sql).get(...args),
        all: () => ({ results: sqlite.prepare(sql).all(...args) }),
        run: async () => ({ meta: sqlite.prepare(sql).run(...args) }),
      });
      return { ...statement(), bind: statement };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const output = statements.map((statement) => statement.all());
        sqlite.exec('COMMIT');
        return output;
      } catch (err) { sqlite.exec('ROLLBACK'); throw err; }
    },
  };
}

const insert = (table, id, payload) => sqlite.prepare(`INSERT INTO ${table}(id, payload) VALUES (?, ?)`).run(id, JSON.stringify(payload));
const update = (table, id, payload) => sqlite.prepare(`UPDATE ${table} SET payload = ?, version = version + 1 WHERE id = ?`).run(JSON.stringify(payload), id);
const noticeKinds = (user = alice) => sqlite.prepare('SELECT kind FROM notifications WHERE user_id = ? ORDER BY id').all(user).map(({ kind }) => kind);
const token = (user = alice, stamp) => signToken({ id: user, role: 'user', passwordSession: stamp });
const getFeed = (user = alice, query = '') => request(app).get(base + query).set('Authorization', 'Bearer ' + token(user));
const operator = (verb, route) => request(app)[verb](control + route).set('Cookie', `${COOKIE}=${session.token}`);
const booking = (userId = alice, values = {}) => ({
  userId, bookingId: 'MY-TEST123', travelDate: '2027-01-08T00:00:00.000Z', status: 'pending',
  payment: { mode: 'live', status: 'not_submitted', remainingAmount: 100, transfers: [] }, ...values,
});
const campaign = (values = {}) => ({ id: randomUUID(), title: 'Festival information', message: 'Pickup times have changed.',
  category: 'festival', priority: 'high', audience: 'all', ...values });

beforeEach(() => {
  process.env.JWT_SECRET = 'fixture-only-notification-signing-secret-1234';
  sqlite = new DatabaseSync(':memory:');
  migration('0001_initial.sql');
  migration('0004_tourism.sql');
  migration('0005_customer_password_resets.sql');
  // These existing accounts and bookings must not generate historical events.
  insert('users', alice, { email: 'alice@example.invalid', firstName: 'Alice', lastName: 'Traveller' });
  insert('users', bob, { email: 'bob@example.invalid', firstName: 'Bob', lastName: 'Traveller' });
  session = newSession(false);
  insert('admins', fixtureAdmin, { sessionHash: session.hash, sessionExpiresAt: session.expiresAt });
  migration('0006_notifications.sql');
  db = fixtureDatabase();
  app = express();
  app.use(express.json(), (_req, _res, next) => databaseContext.run(db, next));
  app.use(base, customer);
  app.use(control, admin);
  app.use(errorHandler);
});

afterEach(() => {
  sqlite.close();
  if (oldSession === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = oldSession;
});

test('migration avoids backfill and welcome and password alerts are transactional', async () => {
  expect(noticeKinds()).toEqual([]);
  const id = '100000000000000000000004';
  sqlite.exec('BEGIN');
  insert('users', id, { email: 'new@example.invalid' });
  expect(noticeKinds(id)).toEqual(['welcome']);
  sqlite.exec('ROLLBACK');
  expect(noticeKinds(id)).toEqual([]);
  insert('users', id, { email: 'new@example.invalid' });
  update('users', id, { email: 'new@example.invalid', passwordSession: 'changed' });
  update('users', id, { email: 'new@example.invalid', passwordSession: 'changed' });
  expect(noticeKinds(id)).toEqual(['welcome', 'password_changed']);
  expect((await getFeed(id)).status).toBe(401);
  const current = await request(app).get(base).set('Authorization', 'Bearer ' + token(id, 'changed'));
  expect(current.body.items[0].kind).toBe('password_changed');
});

test('booking, transfers, receipt, cancellation and feedback follow committed state changes once', () => {
  const trip = booking();
  insert('bookings', 'booking-a', trip);
  const transfer = { _id: '200000000000000000000001', status: 'pending' };
  trip.payment.transfers.push(transfer);
  trip.payment.status = 'pending';
  update('bookings', 'booking-a', trip);
  update('bookings', 'booking-a', trip);
  transfer.status = 'rejected';
  update('bookings', 'booking-a', trip);
  const second = { _id: '200000000000000000000002', status: 'pending' };
  trip.payment.transfers.push(second);
  update('bookings', 'booking-a', trip);
  second.status = 'approved';
  second.receipt = { number: 'MYR-TEST' };
  trip.status = 'confirmed';
  update('bookings', 'booking-a', trip);
  trip.trip = { pickupPoint: 'Test pickup' };
  update('bookings', 'booking-a', trip);
  update('bookings', 'booking-a', trip);
  trip.status = 'completed';
  update('bookings', 'booking-a', trip);
  const cancelled = booking(alice, { bookingId: 'MY-TEST456' });
  insert('bookings', 'booking-b', cancelled);
  cancelled.status = 'cancelled';
  update('bookings', 'booking-b', cancelled);
  expect(noticeKinds().sort()).toEqual([
    'booking_received', 'payment_pending', 'payment_submitted', 'payment_rejected', 'payment_submitted', 'booking_confirmed',
    'receipt_available', 'payment_verified', 'booking_updated', 'booking_completed', 'feedback_request', 'booking_received',
    'payment_pending', 'booking_cancelled',
  ].sort());
  expect(sqlite.prepare("SELECT action_url FROM notifications WHERE kind = 'receipt_available'").get().action_url)
    .toBe('/dashboard/bookings/MY-TEST123?section=payment#receipt-200000000000000000000002');
});

test('enquiry replies and quotations are scoped and do not duplicate on repeated saves', () => {
  const entry = { userId: alice, replies: [] };
  insert('enquiries', '200000000000000000000001', entry);
  entry.replies.push({ author: 'admin', message: 'We can help.' });
  update('enquiries', '200000000000000000000001', entry);
  entry.replies.push({ author: 'admin', message: 'We can help.' });
  update('enquiries', '200000000000000000000001', entry);
  entry.resolvedAt = new Date();
  update('enquiries', '200000000000000000000001', entry);
  const tour = { userId: bob, status: 'received' };
  const ref = 'MYT-200000000000000000000001';
  insert('tourism_enquiries', ref, tour);
  tour.status = 'under_review';
  update('tourism_enquiries', ref, tour);
  tour.status = 'quoted';
  tour.quote = { revision: '1', items: [], journey: 'Test itinerary' };
  update('tourism_enquiries', ref, tour);
  tour.quote.revision = '2';
  update('tourism_enquiries', ref, tour);
  expect(noticeKinds()).toEqual(['enquiry_received', 'enquiry_reply', 'enquiry_resolved']);
  expect(noticeKinds(bob)).toEqual(['tour_received', 'tour_updated', 'tour_quote']);
});

test('customer authorization, read cutoff, filters, deletion and recent cursor', async () => {
  insert('bookings', 'first', booking());
  insert('bookings', 'second', booking(bob, { bookingId: 'MY-TESTBOB' }));
  const { body: feed } = await getFeed(alice, '?category=booking&status=unread');
  expect(feed.items).toHaveLength(1);
  const id = feed.items[0].id;
  expect((await request(app).get(base)).status).toBe(401);
  expect((await request(app).patch(`${base}/${id}/read`).set('Authorization', 'Bearer ' + token(bob))).status).toBe(404);
  expect((await request(app).delete(`${base}/${id}`).set('Authorization', 'Bearer ' + token(bob))).status).toBe(404);
  const summary = await getFeed(alice, '/recent?since=' + id);
  expect(summary.body).toMatchObject({ unread: 2, newUnread: 1 });
  expect((await request(app).patch(base + '/read-all').set('Authorization', 'Bearer ' + token()).send({ through: id })).status).toBe(204);
  expect((await getFeed(alice, '?status=unread')).body.items).toHaveLength(1);
  expect((await getFeed(bob, '?status=unread')).body.items).toHaveLength(2);
  expect((await request(app).delete(`${base}/${id}`).set('Authorization', 'Bearer ' + token())).status).toBe(204);
  expect((await getFeed()).body.items).toHaveLength(1);
  expect((await getFeed(alice, '?page=0')).status).toBe(400);
});

test('admin authorization, safe action validation, scheduling, campaign retry and read tracking', async () => {
  expect((await request(app).get(control + '/stats').set('Authorization', 'Bearer ' + token())).status).toBe(401);
  expect((await operator('post', '/campaigns').send(campaign({ actionUrl: '//example.invalid' }))).status).toBe(400);
  expect((await operator('post', '/campaigns').send(campaign({ actionUrl: '/dashboard/%2f%2fexample.invalid' }))).status).toBe(400);
  const date = Date.now() + 300000;
  const pending = campaign({ scheduledAt: date });
  const cancelled = campaign({ scheduledAt: date, title: 'Cancelled event' });
  expect((await operator('post', '/campaigns').send(pending)).status).toBe(202);
  expect((await operator('post', '/campaigns').send(cancelled)).status).toBe(202);
  expect((await operator('patch', `/campaigns/${cancelled.id}/cancel`)).status).toBe(204);
  expect((await operator('get', '/campaigns?status=active')).body.items.map(({ id }) => id)).toEqual([pending.id]);
  expect((await operator('put', '/settings/password_changed').send({ enabled: false })).status).toBe(400);
  await runCampaigns(db, date - 1);
  expect(noticeKinds()).toEqual([]);
  await Promise.all([runCampaigns(db, date), runCampaigns(db, date)]);
  expect(noticeKinds()).toEqual(['announcement']);
  expect(noticeKinds(bob)).toEqual(['announcement']);
  expect((await operator('post', '/campaigns').send(pending)).status).toBe(202);
  const id = (await getFeed()).body.items[0].id;
  expect((await request(app).patch(`${base}/${id}/read`).set('Authorization', 'Bearer ' + token())).status).toBe(204);
  expect((await operator('get', '/stats')).body).toEqual({ total: 2, read: 1, unread: 1, scheduled: 0 });
  const deliveries = await operator('get', `/history?campaign=${pending.id}&status=read&search=alice`);
  expect(deliveries.body.items).toHaveLength(1);
  const campaigns = await operator('get', '/campaigns?status=sent');
  expect(campaigns.body.items[0]).toMatchObject({ recipients: 2, read: 1 });
  expect((await operator('patch', `/campaigns/${pending.id}/cancel`)).status).toBe(409);
});

test('immediate and segmented sends plus bounded cursor fan-out', async () => {
  insert('bookings', 'first', booking());
  insert('tourism_enquiries', 'MYT-200000000000000000000001', { userId: bob, status: 'quoted' });
  const individual = campaign({ audience: 'individual', targetId: bob });
  const pilgrimage = campaign({ audience: 'pilgrimage' });
  const tourism = campaign({ audience: 'tourism' });
  const pending = campaign({ audience: 'pending_payment' });
  expect((await request(app).get(control + '/recipient-count?audience=all')).status).toBe(401);
  expect((await operator('get', '/recipient-count?audience=all')).body).toEqual({ count: 2 });
  for (const audience of ['pilgrimage', 'tourism', 'pending_payment', `individual&targetId=${bob}`]) {
    expect((await operator('get', `/recipient-count?audience=${audience}`)).body).toEqual({ count: 1 });
  }
  for (const fields of [individual, pilgrimage, tourism, pending]) expect((await operator('post', '/campaigns').send(fields)).status).toBe(202);
  const deliveries = (user) => sqlite.prepare('SELECT campaign_id FROM notifications WHERE user_id = ? AND campaign_id IS NOT NULL ORDER BY id').all(user).map((row) => row.campaign_id);
  expect(deliveries(alice)).toEqual([pilgrimage.id, pending.id]);
  expect(deliveries(bob)).toEqual([individual.id, tourism.id]);

  for (let i = 0; i < 103; i++) insert('users', (i + 20).toString(16).padStart(24, '0'), { email: `fixture${i}@example.invalid` });
  const all = campaign();
  expect((await operator('post', '/campaigns').send(all)).status).toBe(202);
  expect(sqlite.prepare('SELECT status FROM notification_campaigns WHERE id = ?').get(all.id).status).toBe('sending');
  await deliverCampaign(db, all.id, Date.now());
  await deliverCampaign(db, all.id, Date.now());
  expect(sqlite.prepare('SELECT count(*) AS total FROM notifications WHERE campaign_id = ?').get(all.id).total).toBe(105);
});

test('India date reminders are idempotent and skip cancelled, completed, deleted, demo and reviewing payments', async () => {
  const add = (index, date, status, extra = {}) => insert('bookings', `booking-${index}`, booking(alice, {
    bookingId: `MY-TEST-${index}`, travelDate: date + 'T00:00:00.000Z', status, ...extra,
  }));
  add(1, '2027-01-08', 'confirmed');
  add(2, '2027-01-04', 'confirmed');
  add(3, '2027-01-02', 'confirmed');
  add(4, '2027-01-02', 'cancelled');
  add(5, '2027-01-02', 'completed');
  add(6, '2027-01-02', 'confirmed', { deletedAt: '2026-12-31' });
  add(7, '2027-01-02', 'pending', { payment: { mode: 'demo', remainingAmount: 50 } });
  add(8, '2027-01-02', 'pending', { payment: { mode: 'live', remainingAmount: 50, status: 'pending' } });
  add(9, '2027-01-02', 'pending');
  const indiaJanOne = Date.parse('2026-12-31T19:00:00Z');
  await runReminders(db, indiaJanOne);
  await runReminders(db, indiaJanOne);
  const rows = sqlite.prepare("SELECT title FROM notifications WHERE kind IN ('travel_reminder', 'payment_reminder') ORDER BY title").all();
  expect(rows.map(({ title }) => title)).toEqual(['Payment reminder', 'Payment reminder', 'Payment reminder', 'Travel in 1 day', 'Travel in 3 days', 'Travel in 7 days']);
  expect((await operator('put', '/settings/travel_reminder').send({ enabled: false })).status).toBe(204);
  add(10, '2027-01-08', 'confirmed');
  await runReminders(db, indiaJanOne);
  expect(sqlite.prepare("SELECT count(*) AS total FROM notifications WHERE kind = 'travel_reminder'").get().total).toBe(3);
});
