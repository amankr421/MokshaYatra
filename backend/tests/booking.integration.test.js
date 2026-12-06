const request = require('supertest');
const mongoose = require('mongoose');
const { createHash, createHmac, randomUUID } = require('crypto');
const app = require('../server');
const connectDB = require('../config/db');
const Admin = require('../models/Admin');
const Booking = require('../models/Booking');
const Enquiry = require('../models/Enquiry');
const RetiredPaymentReference = require('../models/RetiredPaymentReference');

const port = Number(process.env.MOKSHAYATRA_TEST_MONGO_PORT);
const integration = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;
const origin = 'http://localhost:5173';
const date = new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10);
const adminPassword = 'testing-admin-password';

function authenticatorCode() {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', '12345678901234567890').update(counter).digest();
  return String((digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}

function bookingInput(extra = {}) {
  return {
    requestKey: randomUUID(), name: 'Test Traveller', email: 'traveller@example.test',
    mobile: '9999999999', packageType: 'Gold', peopleCount: 2, travelDate: date, ...extra,
  };
}

integration('launch workflows using isolated local MongoDB', () => {
  const database = 'mokshayatra_test_' + randomUUID().replaceAll('-', '');
  let admin;
  let customerToken;
  const asCustomer = (agent) => agent.set('Authorization', 'Bearer ' + customerToken);

  beforeAll(async () => {
    process.env.MONGODB_URI = `mongodb://127.0.0.1:${port}/${database}`;
    process.env.MANUAL_UPI_ENABLED = 'false';
    process.env.BOOKING_UPI_ID = 'testing@example';
    process.env.ADMIN_TOTP_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    await connectDB();
    await Admin.create({ email: 'operator@example.test', name: 'Operator', password: adminPassword });
    const code = authenticatorCode();
    admin = request.agent(app);
    const res = await admin.post('/api/admin/login').set('Origin', origin)
      .send({ email: 'operator@example.test', password: 'testing-admin-password', code });
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly; SameSite=Strict/);
    const replay = await request(app).post('/api/admin/login').set('Origin', origin)
      .send({ email: 'operator@example.test', password: 'testing-admin-password', code });
    expect(replay.status).toBe(401);
    const customer = { firstName: 'Test', lastName: 'Traveller', email: 'traveller@example.test', phone: '9999999999', password: 'testing-secret-password' };
    const registered = await request(app).post('/api/auth/register').send(customer);
    expect(registered.status).toBe(201);
    expect(registered.body).not.toHaveProperty('token');
    const login = await request(app).post('/api/auth/login').send({ email: customer.email, password: customer.password });
    expect(login.status).toBe(200);
    customerToken = login.body.token;
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === database) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  });

  test('requires sign-in and uses the profile contact details when saving an idempotent booking', async () => {
    const payload = bookingInput({ status: 'confirmed', package: { price: 1 }, payment: { paidAmount: 30000 },
      name: 'Forged Contact', email: 'wrong@example.test', mobile: '9000000000' });
    expect((await request(app).post('/api/bookings').send(payload)).status).toBe(401);
    const res = await asCustomer(request(app).post('/api/bookings')).send(payload);
    expect(res.status).toBe(201);
    expect(res.body.upiId).toBeNull();
    expect(res.body.data).toMatchObject({ status: 'pending', package: { price: 30000 }, payment: { paidAmount: 0, remainingAmount: 30000 } });
    expect(res.body.data.email).toBeUndefined();
    const retry = await asCustomer(request(app).post('/api/bookings')).send(payload);
    expect(retry.status).toBe(200);
    expect(retry.body.data.bookingId).toBe(res.body.data.bookingId);
    const listing = await admin.get('/api/bookings/all');
    expect(listing.body.data[0]).toMatchObject({ name: 'Test Traveller', email: 'traveller@example.test', mobile: '9999999999' });
    expect((await request(app).get('/api/bookings/customers')).status).toBe(401);
    const customers = await admin.get('/api/bookings/customers').query({ search: 'traveller@example.test' });
    expect(customers.body.data[0]).toMatchObject({ email: 'traveller@example.test', bookings: 1 });
    const beforeBookings = await admin.get('/api/bookings/stats').query({ to: '2000-01-01' });
    expect(beforeBookings.body.data.totalBookings).toBe(0);
    expect((await admin.get('/api/bookings/all').query({ from: '2026-02-30' })).status).toBe(400);
    const badOrigin = await admin.patch(`/api/bookings/${res.body.data.bookingId}/status`)
      .set('Origin', 'https://untrusted.example').send({ status: 'confirmed' });
    expect(badOrigin.status).toBe(403);
  });

  test('keeps UTR pending, persists an advance and blocks the same UTR from being credited twice', async () => {
    process.env.MANUAL_UPI_ENABLED = 'true';
    const makePayment = async () => {
      const booking = await asCustomer(request(app).post('/api/bookings')).send(bookingInput({ payByUpi: true }));
      expect(booking.status).toBe(201);
      const { bookingId } = booking.body.data;
      const uri = `/api/bookings/${bookingId}/transfers`;
      const payment = await asCustomer(request(app).post(uri))
        .send({ reference: '000123456789', amountPaise: 500000 });
      expect(payment.status).toBe(201);
      expect(payment.body.data.payment).toMatchObject({ paidAmount: 0, remainingAmount: 30000, status: 'pending', mode: 'live' });
      const queue = await admin.get('/api/bookings/all').query({ search: bookingId, paymentStatus: 'pending' });
      const transfer = queue.body.data[0].payment.transfers[0];
      return { bookingId, transfer, uri: uri + '/' + transfer._id };
    };
    const first = await makePayment();
    const tooEarly = await admin.patch(`/api/bookings/${first.bookingId}/status`).set('Origin', origin).send({ status: 'confirmed' });
    expect(tooEarly.status).toBe(409);
    const approved = await admin.patch(first.uri).set('Origin', origin).send({ decision: 'approved' });
    expect(approved.status).toBe(200);
    expect(approved.body.data).toMatchObject({ status: 'confirmed', payment: { status: 'partial', paidAmount: 5000, remainingAmount: 25000 } });
    expect(approved.body.data.payment.transfers[0].reviewedBy).toBeTruthy();
    const second = await makePayment();
    const duplicate = await admin.patch(second.uri).set('Origin', origin).send({ decision: 'approved' });
    expect(duplicate.status).toBe(409);
    const rejected = await admin.patch(second.uri).set('Origin', origin).send({ decision: 'rejected', reason: 'Reference already applied' });
    expect(rejected.body.data.payment).toMatchObject({ status: 'rejected', paidAmount: 0 });
    const receiptPath = first.uri + '/receipt';
    expect((await request(app).get(receiptPath)).status).toBe(401);
    const pdf = await admin.get(receiptPath);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.headers['content-disposition']).toMatch(/MYR-.*\.pdf/);
    expect((await asCustomer(request(app).get(`/api/bookings/${first.bookingId}/my-receipts/${first.transfer._id}`))).status).toBe(200);
    const complete = await admin.patch(`/api/bookings/${first.bookingId}/status`).set('Origin', origin).send({ status: 'completed' });
    expect(complete.body.data).toMatchObject({ status: 'completed', payment: { remainingAmount: 25000 } });
    const link = await admin.get(`/api/bookings/${first.bookingId}/payment-link`);
    expect(link.body).toEqual({ access: null, requiresLogin: true });
    expect((await request(app).get(`/api/bookings/${first.bookingId}/payment`)).status).toBe(401);
    const summary = await asCustomer(request(app).get(`/api/bookings/${first.bookingId}/payment`));
    expect(summary.body.payment.methods).toContain('upi');
    const balance = await asCustomer(request(app).post(`/api/bookings/${first.bookingId}/transfers`))
      .send({ reference: '000123456788', amountPaise: 2500000, method: 'upi' });
    expect(balance.status).toBe(201);
    const afterBalance = await admin.get('/api/bookings/all').query({ search: first.bookingId });
    const balanceTransfer = afterBalance.body.data[0].payment.transfers.find((transfer) => transfer.status === 'pending');
    const paid = await admin.patch(`/api/bookings/${first.bookingId}/transfers/${balanceTransfer._id}`).set('Origin', origin).send({ decision: 'approved' });
    expect(paid.body.data).toMatchObject({ status: 'completed', payment: { status: 'approved', paidAmount: 30000, remainingAmount: 0 } });
    const stats = await admin.get('/api/bookings/stats');
    expect(stats.body.data.totalRevenue).toBe(30000);

    const bookingPath = `/api/bookings/${first.bookingId}`;
    expect((await admin.delete(bookingPath).set('Origin', origin)).status).toBe(204);
    const digests = ['000123456789', '000123456788'].map((reference) => createHash('sha256').update(reference).digest('hex'));
    expect(await RetiredPaymentReference.countDocuments({ _id: { $in: digests } })).toBe(2);
    expect((await admin.get(receiptPath)).status).toBe(404);
    expect((await admin.patch(bookingPath + '/restore').set('Origin', origin)).status).toBe(204);
    expect((await admin.get(receiptPath)).status).toBe(200);
  });

  test('demonstrates bank and QR checkout with fictional details and keeps demo amounts out of revenue', async () => {
    const saveSettings = (data) => admin.put('/api/bookings/payment-settings').set('Origin', origin).send(data);
    expect((await saveSettings({ mode: 'demo' })).status).toBe(403);
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now');
    try {
      clock.mockReturnValue(now + 60000);
      const authentication = { password: adminPassword, code: authenticatorCode() };
      expect((await saveSettings({ mode: 'live', auth: authentication })).status).toBe(400);
      expect((await saveSettings({ mode: 'demo', auth: authentication })).status).toBe(403);
      clock.mockReturnValue(now + 90000);
      expect((await saveSettings({ mode: 'demo', auth: { password: adminPassword, code: authenticatorCode() } })).status).toBe(200);
    } finally {
      clock.mockRestore();
    }
    const checkout = await asCustomer(request(app).post('/api/bookings')).send(bookingInput({ payByTransfer: true }));
    expect(checkout.status).toBe(201);
    expect(checkout.body.payment).toMatchObject({ demo: true, paymentUrl: null, methods: ['upi', 'bank'] });
    expect(checkout.body.payment.qr).toMatch(/^data:image\/png;base64,/);
    expect(checkout.body.payment.bank.account).toBe('000000000000');
    const { bookingId } = checkout.body.data;
    const transfer = await asCustomer(request(app).post(`/api/bookings/${bookingId}/transfers`))
      .send({ reference: 'DEMOBANK123', amountPaise: 10000, method: 'bank' });
    expect(transfer.status).toBe(201);
    const queue = await admin.get('/api/bookings/all').query({ search: bookingId, paymentStatus: 'pending' });
    const id = queue.body.data[0].payment.transfers[0]._id;
    const approved = await admin.patch(`/api/bookings/${bookingId}/transfers/${id}`).set('Origin', origin).send({ decision: 'approved' });
    expect(approved.body.data).toMatchObject({ status: 'confirmed', payment: { mode: 'demo', paidAmount: 100 } });
    expect((await admin.get('/api/bookings/stats')).body.data).toMatchObject({
      totalRevenue: 30000,
      demoRevenue: 100,
      outstandingBalance: 0,
      demoOutstandingBalance: checkout.body.data.package.price - 100,
    });
    const due = await admin.get('/api/bookings/all').query({ search: bookingId, paymentStatus: 'balance_due' });
    expect(due.body.total).toBe(1);
    const tripPath = `/api/bookings/${bookingId}/trip`;
    const tripFields = {
      pickupPoint: 'Gaya Junction railway station', hotelName: 'Fixture stay', dayOne: 'Meet coordinator',
      cabType: 'AC sedan', hotelPhotoUrl: 'https://images.example.test/stay.jpg',
      sightseeing: [{ name: 'Mangla Gauri Mandir', note: 'Meet at 10:00', photoUrl: '' }],
    };
    expect((await asCustomer(request(app).put(tripPath)).send(tripFields)).status).toBe(401);
    const trip = await admin.put(tripPath).set('Origin', origin).send(tripFields);
    expect(trip.status).toBe(200);
    expect((await admin.put(tripPath).set('Origin', origin)
      .send({ hotelName: 'Should not be saved', sightseeing: [{ name: 'Invalid image', photoUrl: 'http://example.test/image.jpg' }] })).status).toBe(400);
    const details = await asCustomer(request(app).get(`/api/bookings/${bookingId}`));
    expect(details.body.data).toMatchObject({
      trip: tripFields,
      payment: { paidAmount: 100, remainingAmount: 29900, transfers: [{ status: 'approved', reference: 'DEMOBANK123', amountPaise: 10000 }] },
    });
    expect((await admin.put(tripPath).set('Origin', origin)
      .send({ hotelPhotoUrl: '', sightseeing: [] })).status).toBe(200);
    const edited = await asCustomer(request(app).get(`/api/bookings/${bookingId}`));
    expect(edited.body.data.trip).toMatchObject({ hotelName: 'Fixture stay', sightseeing: [] });
    expect(edited.body.data.trip).not.toHaveProperty('hotelPhotoUrl');

    const bookingPath = `/api/bookings/${bookingId}`;
    const beforeTrash = await admin.get('/api/bookings/stats');
    expect((await asCustomer(request(app).delete(bookingPath))).status).toBe(401);
    expect((await asCustomer(request(app).get('/api/bookings/trash'))).status).toBe(401);
    expect((await admin.delete(bookingPath).set('Origin', origin)).status).toBe(204);
    expect((await admin.get('/api/bookings/all').query({ search: bookingId })).body.total).toBe(0);
    expect((await admin.get('/api/bookings/stats')).body.data.totalBookings).toBe(beforeTrash.body.data.totalBookings - 1);
    expect((await asCustomer(request(app).get(bookingPath))).status).toBe(404);
    const mine = await asCustomer(request(app).get('/api/bookings/mine'));
    expect(mine.body.data.map((booking) => booking.bookingId)).not.toContain(bookingId);
    const trash = await admin.get('/api/bookings/trash').query({ search: bookingId });
    expect(trash.body.total).toBe(1);
    const { deletedAt, purgeAt } = trash.body.data[0];
    expect(Date.parse(purgeAt) - Date.parse(deletedAt)).toBe(30 * 86400000);
    const restorePath = bookingPath + '/restore';
    expect((await admin.patch(restorePath).set('Origin', origin)).status).toBe(204);
    expect((await asCustomer(request(app).get(bookingPath))).body.data.trip.hotelName).toBe('Fixture stay');
    expect((await Booking.findOne({ bookingId }).lean()).purgeAt).toBeUndefined();

    expect((await admin.delete(bookingPath).set('Origin', origin)).status).toBe(204);
    await Booking.updateOne({ bookingId }, { $set: { purgeAt: new Date(Date.now() - 1000) } });
    expect((await admin.get('/api/bookings/trash').query({ search: bookingId })).body.total).toBe(0);
    expect((await admin.patch(restorePath).set('Origin', origin)).status).toBe(404);
    expect(await Booking.collection.indexes()).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: { purgeAt: 1 }, expireAfterSeconds: 0 }),
    ]));
  });

  test('shows a signed-in traveller only their own booking and resolves a saved enquiry', async () => {
    const makeUser = (email) => request(app).post('/api/auth/register').send({
      firstName: 'Test', lastName: 'Traveller', email, phone: '9999999999', password: 'testing-secret-password',
    });
    const owner = await makeUser('owner@example.test');
    const other = await makeUser('other@example.test');
    expect(owner.status).toBe(201);
    expect(other.status).toBe(201);
    const signIn = (email) => request(app).post('/api/auth/login').send({ email, password: 'testing-secret-password' });
    const ownerLogin = await signIn('owner@example.test');
    const otherLogin = await signIn('other@example.test');
    expect(ownerLogin.status).toBe(200);
    expect(otherLogin.status).toBe(200);
    const booked = await request(app).post('/api/bookings').set('Authorization', 'Bearer ' + ownerLogin.body.token).send(bookingInput());
    expect(booked.status).toBe(201);
    const id = booked.body.data.bookingId;
    const unauthorized = await request(app).get(`/api/bookings/${id}`).set('Authorization', 'Bearer ' + otherLogin.body.token);
    expect(unauthorized.status).toBe(404);
    const mine = await request(app).get('/api/bookings/mine').set('Authorization', 'Bearer ' + ownerLogin.body.token);
    expect(mine.body.data.map((item) => item.bookingId)).toEqual([id]);
    const review = { bookingId: id, rating: 4, message: 'The pickup was helpful.' };
    const submitReview = (token) => request(app).post('/api/reviews').set('Authorization', 'Bearer ' + token).send(review);
    expect((await request(app).post('/api/reviews').send(review)).status).toBe(401);
    expect((await submitReview(otherLogin.body.token)).status).toBe(403);
    expect((await submitReview(ownerLogin.body.token)).status).toBe(201);
    expect((await submitReview(ownerLogin.body.token)).status).toBe(409);
    expect((await request(app).get('/api/reviews')).body.data).toEqual([]);
    expect((await request(app).get('/api/reviews/moderation')).status).toBe(401);
    const pending = await admin.get('/api/reviews/moderation');
    const reviewPath = '/api/reviews/moderation/' + pending.body.data[0]._id;
    const moderate = (status) => admin.patch(reviewPath).set('Origin', origin).send({ status });
    expect((await moderate('published')).status).toBe(204);
    const publicReview = (await request(app).get('/api/reviews')).body.data[0];
    expect(publicReview).toMatchObject({ name: 'Test T.', rating: 4, message: review.message });
    expect(publicReview).not.toHaveProperty('bookingId');
    expect(publicReview).not.toHaveProperty('userId');
    expect((await moderate('hidden')).status).toBe(204);
    expect((await request(app).get('/api/reviews')).body.data).toEqual([]);
    expect((await moderate('removed')).status).toBe(204);
    expect((await moderate('published')).status).toBe(404);

    const imagesPath = '/api/site-content/images/temple.jpeg';
    const image = 'https://images.example.test/gaya.jpg';
    expect((await asCustomer(request(app).put(imagesPath)).send({ image })).status).toBe(401);
    expect((await admin.put(imagesPath).set('Origin', origin).send({ image: 'javascript:alert(1)' })).status).toBe(400);
    expect((await admin.put(imagesPath).set('Origin', origin).send({ image })).status).toBe(204);
    const card = { title: 'Fixture visitor', image, place: 'Gaya Ji', description: 'A fixture visit.' };
    const newCard = await admin.post('/api/site-content/visitor').set('Origin', origin).send(card);
    expect(newCard.status).toBe(201);
    const cardPath = '/api/site-content/visitor/' + newCard.body.id;
    expect((await request(app).get('/api/site-content')).body.data).toEqual(expect.arrayContaining([
      { id: 'temple.jpeg', kind: 'image', image },
      expect.objectContaining({ id: newCard.body.id, kind: 'visitor', title: card.title }),
    ]));
    expect((await admin.put(cardPath).set('Origin', origin).send({ ...card, hidden: true })).status).toBe(204);
    expect((await request(app).get('/api/site-content')).body.data.find((row) => row.id === newCard.body.id))
      .toEqual({ id: newCard.body.id, kind: 'visitor', hidden: true });
    expect((await request(app).get('/api/site-content/manage')).status).toBe(401);
    expect((await admin.delete(cardPath).set('Origin', origin)).status).toBe(204);
    expect((await admin.put(imagesPath).set('Origin', origin).send({ image: '' })).status).toBe(204);
    expect((await request(app).get('/api/site-content')).body.data).toEqual([]);
    const videoPath = '/api/site-content/hero-video';
    const video = 'https://media.example.test/gaya.webm';
    expect((await asCustomer(request(app).put(videoPath)).send({ video })).status).toBe(401);
    expect((await admin.put(videoPath).set('Origin', origin).send({ video: 'http://media.example.test/gaya.webm' })).status).toBe(400);
    expect((await admin.put(videoPath).set('Origin', origin).send({ video })).status).toBe(204);
    expect((await request(app).get('/api/site-content')).body.data).toEqual([{ id: 'hero', kind: 'video', video }]);
    expect((await admin.put(videoPath).set('Origin', origin).send({ video: '' })).status).toBe(204);
    expect((await request(app).get('/api/site-content')).body.data).toEqual([]);
    expect((await request(app).post('/api/enquiries').send({ message: 'Is the date available?' })).status).toBe(401);
    const legacy = await Enquiry.create({ name: 'Guest', email: 'owner@example.test', message: 'Older enquiry.' });
    const sent = await request(app).post('/api/enquiries').set('Authorization', 'Bearer ' + ownerLogin.body.token)
      .send({ message: 'Is the date available?' });
    expect(sent.status).toBe(201);
    const inbox = await admin.get('/api/enquiries').query({ open: 'true' });
    expect(inbox.body.total).toBe(2);
    expect(inbox.body.data[0].category).toBe('booked');
    expect(inbox.body.data[1]).toMatchObject({ _id: legacy.id, category: 'legacy' });
    const enquiryPath = '/api/enquiries/' + sent.body.data._id;
    const answered = await admin.post(enquiryPath + '/replies').set('Origin', origin).send({ message: 'Yes, the date is available.' });
    expect(answered.status).toBe(201);
    const resolved = await admin.patch(enquiryPath + '/resolve').set('Origin', origin).send({ replyCount: 1 });
    expect(resolved.status).toBe(204);
    expect((await admin.get('/api/enquiries').query({ open: 'true', category: 'booked' })).body.total).toBe(0);
    const participant = request(app).get('/api/enquiries/mine').set('Authorization', 'Bearer ' + ownerLogin.body.token);
    const conversations = (await participant).body.data;
    expect(conversations).toHaveLength(1);
    expect(conversations[0].replies).toMatchObject([{ author: 'admin', message: 'Yes, the date is available.' }]);
    const followUp = await request(app).post(`/api/enquiries/mine/${sent.body.data._id}/replies`)
      .set('Authorization', 'Bearer ' + ownerLogin.body.token).send({ message: 'Can we arrive early?' });
    expect(followUp.status).toBe(201);
    expect(followUp.body.data.resolvedAt).toBeUndefined();
    expect((await admin.post('/api/admin/logout').set('Origin', origin)).status).toBe(204);
    expect((await admin.get('/api/admin/me')).status).toBe(401);
  });
});
