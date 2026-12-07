const express = require('express');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { Booking, SiteContent, TourismEnquiry, User } = require('../persistence');
const { requireAdminSession } = require('../controllers/adminController');
const { requireAuth } = require('../middleware/auth');
const { tourismLimiter } = require('../middleware/rateLimiters');
const asyncHandler = require('../middleware/asyncHandler');
const httpError = require('../services/httpError');
const { getPaymentSettings, paymentMethods } = require('../services/paymentSettings');
const { catalog, saveCatalog, text, dateOnly, choice, array, catalogId } = require('../services/tourismCatalog');

const router = express.Router();
const admin = asyncHandler(requireAdminSession);
const limit = 12;
const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const stages = ['received', 'under_review', 'quoted', 'accepted', 'payment_pending', 'cancelled', 'declined'];
const bookingIdFor = (reference) => 'TOUR-' + reference.slice(4);
const activeBooking = (reference) => ({ bookingId: bookingIdFor(reference), service: 'tourism', ...Booking.activeFilter() });

function reference(req) {
  const value = req.params.reference;
  if (!/^MYT-[A-F0-9]{24}$/.test(value)) throw httpError(404, 'Tourism enquiry unavailable.');
  return value;
}

function integer(value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw httpError(400, 'Check the number of travellers and days.');
  return value;
}

function futureDate(value) {
  const date = dateOnly(value);
  if (date < todayInIndia()) throw httpError(400, 'Choose today or a future date.');
  return date;
}

function statusFor(entry, booking) {
  if (!booking) return entry.status;
  if (['confirmed', 'completed', 'cancelled'].includes(booking.status)) return booking.status;
  return booking.payment.status === 'pending' ? 'payment_verification' : 'payment_pending';
}

async function enrich(entries) {
  const bookingIds = entries.filter((entry) => entry.status === 'payment_pending').map((entry) => bookingIdFor(entry.reference));
  const bookings = bookingIds.length ? await Booking.find({
    service: 'tourism', bookingId: { $in: bookingIds }, ...Booking.activeFilter(),
  }).select('bookingId status payment').lean() : [];
  const byId = new Map(bookings.map((booking) => [booking.bookingId, booking]));
  return entries.map((entry) => {
    const booking = byId.get(bookingIdFor(entry.reference));
    const { _id, userId, ...data } = entry;
    return {
      ...data, status: statusFor(entry, booking),
      booking: booking ? { id: booking.bookingId, status: booking.status, payment: booking.payment.status } : null,
    };
  });
}

async function list(req, res, filter, isAdmin = false) {
  const page = integer(Number(req.query.page ?? 1), 1, 10000);
  const [entries, total] = await Promise.all([
    TourismEnquiry.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    TourismEnquiry.countDocuments(filter),
  ]);
  const data = await enrich(entries);
  if (!isAdmin) return res.json({ data, total, page, limit });
  const [newEnquiries, quotations, accepted, linkedBookings] = await Promise.all([
    TourismEnquiry.countDocuments({ status: 'received' }), TourismEnquiry.countDocuments({ status: 'quoted' }),
    TourismEnquiry.countDocuments({ status: 'accepted' }), Booking.countDocuments({ service: 'tourism', ...Booking.activeFilter() }),
  ]);
  res.json({ data, total, page, limit, stats: { newEnquiries, quotations, accepted, linkedBookings } });
}

router.get('/catalog', asyncHandler(async (req, res) => {
  if (req.query.fresh !== '1') res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  res.json(await catalog());
}));
router.post('/admin/photos', admin, asyncHandler(async (req, res) => {
  const webp = req.body?.webp;
  if (typeof webp !== 'string' || webp.length > 90_000 || !/^[\w+/]+={0,2}$/.test(webp)) throw httpError(400, 'Choose a WebP photo under 65 KB.');
  const bytes = Buffer.from(webp, 'base64');
  if (bytes.length < 20 || bytes.length > 65 * 1024 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.readUInt32LE(4) !== bytes.length - 8 ||
      bytes.toString('ascii', 8, 12) !== 'WEBP' || !['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('ascii', 12, 16))) throw httpError(400, 'Choose a valid WebP photo under 65 KB.');
  const key = createHash('sha256').update(bytes).digest('hex');
  await SiteContent.updateOne({ _id: `tourism-photo:${key}` }, { $set: { kind: 'tourism-photo', data: { webp } } }, { upsert: true });
  res.status(201).json({ src: `/api/tourism/photos/${key}` });
}));
router.get('/photos/:key', asyncHandler(async (req, res) => {
  if (!/^[a-f0-9]{64}$/.test(req.params.key)) return res.sendStatus(404);
  const record = await SiteContent.findById(`tourism-photo:${req.params.key}`).select('data.webp').lean();
  if (!record?.data?.webp) return res.sendStatus(404);
  res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400, immutable', 'X-Content-Type-Options': 'nosniff' });
  res.send(Buffer.from(record.data.webp, 'base64'));
}));
router.get('/admin/catalog', admin, asyncHandler(async (req, res) => res.json(await catalog(true))));
router.put('/admin/catalog/:kind/:id', admin, asyncHandler(async (req, res) => {
  res.json({ data: await saveCatalog(req.params.kind, req.params.id, req.body) });
}));

router.post('/enquiries', requireAuth, tourismLimiter, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const [user, available] = await Promise.all([
    User.findById(req.user.id).select('firstName lastName email phone').lean(), catalog(),
  ]);
  if (!user) throw httpError(401, 'Sign in with an active account.');
  const selected = available.customTour?.id === body.packageId ? available.customTour : available.packages.find((item) => item.id === body.packageId);
  if (!selected) throw httpError(400, 'Choose an available tourism package.');
  const phone = text(body.phone ?? user.phone, 28, true).replace(/[\s()-]/g, '');
  if (!/^\+?[0-9]{7,15}$/.test(phone)) throw httpError(400, 'Enter a valid mobile number with country code if applicable.');
  const ids = new Set(available.destinations.map((item) => item.id));
  const preferences = {
    date: futureDate(body.date), adults: integer(body.adults, 1, 40), children: integer(body.children, 0, 30),
    duration: integer(body.duration, 1, 14),
    pickup: text(body.pickup, 180, true), drop: text(body.drop, 180, true),
    transport: choice(body.transport, ['Sedan', 'SUV', 'Larger group vehicle', 'No transport required']),
    accommodation: choice(body.accommodation, ['No hotel required', 'Budget', 'Standard', 'Premium']),
    guide: choice(body.guide, ['Requested', 'Not required']),
    meals: body.meals === true,
    language: text(body.language, 100), budget: text(body.budget, 150),
    special: text(body.special, 1800),
    destinations: [...new Set(array(body.destinations, 23, (id) => catalogId(id, ids)))],
  };
  const reference = 'MYT-' + randomBytes(12).toString('hex').toUpperCase();
  await TourismEnquiry.create({
    _id: reference, reference, userId: req.user.id, status: 'received',
    name: `${user.firstName} ${user.lastName}`, email: user.email, phone,
    packageId: selected.id, packageTitle: selected.title, preferences,
  });
  res.status(201).json({ reference });
}));

router.get('/enquiries/mine', requireAuth, asyncHandler((req, res) => {
  const filter = { userId: req.user.id };
  if (req.query.tour !== undefined) {
    if (typeof req.query.tour !== 'string' || !/^MYT-[A-F0-9]{24}$/.test(req.query.tour)) throw httpError(404, 'Tourism enquiry unavailable.');
    filter._id = req.query.tour;
  }
  return list(req, res, filter);
}));

router.post('/enquiries/:reference/decision', requireAuth, tourismLimiter, asyncHandler(async (req, res) => {
  const id = reference(req);
  const decision = choice(req.body?.decision, ['accepted', 'declined']);
  const revision = text(req.body?.revision, 60, true);
  const changed = await TourismEnquiry.findOneAndUpdate({
    _id: id, userId: req.user.id, status: 'quoted', 'quote.revision': revision,
    'quote.validUntil': { $gte: todayInIndia() },
  }, { $set: { status: decision, decisionAt: new Date() } }, { new: true });
  if (!changed) throw httpError(409, 'The quotation has expired, changed or already been answered. Refresh your enquiries.');
  res.status(204).end();
}));

router.get('/admin/enquiries', admin, asyncHandler((req, res) => {
  const stage = choice(req.query.stage, stages, '');
  const search = text(req.query.search, 120);
  const expression = search ? new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
  return list(req, res, {
    ...(stage && { status: stage }),
    ...(expression && { $or: ['reference', 'name', 'email', 'packageTitle'].map((field) => ({ [field]: expression })) }),
  }, true);
}));

router.patch('/admin/enquiries/:reference/stage', admin, asyncHandler(async (req, res) => {
  const next = choice(req.body?.stage, ['under_review', 'cancelled']);
  const allowed = next === 'under_review' ? ['received', 'declined'] : ['received', 'under_review', 'quoted', 'accepted', 'declined'];
  const changed = await TourismEnquiry.updateOne({ _id: reference(req), status: { $in: allowed } }, { $set: { status: next } });
  if (!changed.matchedCount) throw httpError(409, 'This enquiry changed. Refresh before updating it.');
  res.status(204).end();
}));

router.put('/admin/enquiries/:reference/quotation', admin, asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (body.servicesConfirmed !== true) throw httpError(400, 'Verify service availability before sending a quotation.');
  const items = array(body.items, 25, (item) => ({
    label: text(item?.label, 160, true), amountPaise: integer(item?.amountPaise, 0, 100000000),
  }));
  const totalPaise = items.reduce((total, item) => total + item.amountPaise, 0);
  if (totalPaise < 100 || totalPaise > 100000000) throw httpError(400, 'Enter an itemized quotation with a valid total.');
  const quote = {
    revision: randomUUID(), items, totalPaise, validUntil: futureDate(body.validUntil),
    journey: text(body.journey, 3500, true), terms: text(body.terms, 2000, true),
    servicesConfirmed: body.servicesConfirmed === true, issuedAt: new Date(),
  };
  const changed = await TourismEnquiry.updateOne({
    _id: reference(req), status: { $in: ['received', 'under_review', 'quoted', 'declined'] },
  }, { $set: { quote, status: 'quoted' }, $unset: { decisionAt: 1 } });
  if (!changed.matchedCount) throw httpError(409, 'This quotation was already accepted or the enquiry is unavailable.');
  res.status(204).end();
}));

router.post('/admin/enquiries/:reference/convert', admin, asyncHandler(async (req, res) => {
  const id = reference(req);
  const filter = activeBooking(id);
  const existing = await Booking.findOne(filter).select('bookingId').lean();
  if (existing) return res.json({ bookingId: existing.bookingId });
  const entry = await TourismEnquiry.findById(id).lean();
  if (!entry || !['accepted', 'payment_pending'].includes(entry.status) || !entry.quote?.servicesConfirmed) {
    throw httpError(409, 'An accepted quotation with confirmed arrangements is required.');
  }
  const date = futureDate(entry.preferences.date);
  const settings = await getPaymentSettings();
  if (settings.mode !== 'live' || !paymentMethods(settings).length) throw httpError(409, 'Live payment details are not configured in Payment settings.');
  if (entry.status === 'accepted') {
    const claimed = await TourismEnquiry.updateOne({ _id: id, status: 'accepted', 'quote.revision': entry.quote.revision },
      { $set: { status: 'payment_pending' } });
    if (!claimed.matchedCount) {
      const latest = await TourismEnquiry.findById(id).select('status').lean();
      if (latest?.status !== 'payment_pending') throw httpError(409, 'This quotation changed. Refresh before proceeding.');
    }
  }
  const price = entry.quote.totalPaise / 100;
  try {
    const booking = await Booking.create({
      bookingId: filter.bookingId, service: 'tourism', tourismReference: id, userId: entry.userId,
      name: entry.name, email: entry.email, mobile: entry.phone, travelDate: new Date(date),
      peopleCount: entry.preferences.adults + entry.preferences.children,
      package: { type: entry.packageTitle, price },
      payment: { mode: 'live', paidAmount: 0, remainingAmount: price, status: 'not_submitted', transfers: [] },
    });
    res.status(201).json({ bookingId: booking.bookingId });
  } catch (error) {
    if (error.code !== 11000 || !await Booking.exists(filter)) throw error;
    res.json({ bookingId: filter.bookingId });
  }
}));

module.exports = router;
