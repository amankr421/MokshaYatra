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
const { readSetups } = require('../services/tourismPricing');

const router = express.Router();
router.use(require('./tourismBooking'));
const admin = asyncHandler(requireAdminSession);
const limit = 12;
const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const stages = ['received', 'under_review', 'quoted', 'accepted', 'payment_pending', 'cancelled', 'declined'];
const bookingIdFor = (reference) => 'TOUR-' + reference.slice(4);
const activeBooking = (reference) => ({ bookingId: bookingIdFor(reference), service: 'tourism', ...Booking.activeFilter() });
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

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
  if (body.requestKey !== undefined && (typeof body.requestKey !== 'string' || !uuid.test(body.requestKey))) {
    throw httpError(400, 'Invalid enquiry request key.');
  }
  const key = 'MYT-' + (body.requestKey ? createHash('sha256').update(req.user.id + ':' + body.requestKey).digest('hex').slice(0, 24)
    : randomBytes(12).toString('hex')).toUpperCase();
  const own = { _id: key, userId: req.user.id };
  if (body.requestKey && await TourismEnquiry.exists(own)) return res.json({ reference: key });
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
    transport: choice(body.transport, ['Sedan', 'MPV', 'SUV', 'Larger group vehicle', 'No transport required']),
    accommodation: choice(body.accommodation, ['No hotel required', 'Budget', 'Standard', 'Premium']),
    guide: choice(body.guide, ['Requested', 'Not required']),
    meals: body.meals === true,
    language: text(body.language, 100), budget: text(body.budget, 150),
    special: text(body.special, 1800),
    destinations: [...new Set(array(body.destinations, 23, (id) => catalogId(id, ids)))],
  };
  if (body.planner) {
    const planner = body.planner;
    const meals = [...new Set(array(planner.meals, 4, (meal) => choice(meal, ['meal-breakfast', 'meal-lunch', 'meal-dinner', 'meal-full'])))];
    if (meals.length > 1 && meals.includes('meal-full')) throw httpError(400, 'Choose the full meal plan or individual meals.');
    preferences.planner = {
      area: choice(planner.area, ['Gaya Ji', 'Bodh Gaya', 'Both cities']),
      group: choice(planner.group, ['Family', 'Couple', 'Solo', 'Pilgrimage', 'Group']),
      pace: choice(planner.pace, ['Relaxed', 'Balanced', 'Maximum sightseeing']),
      dateFlexible: planner.dateFlexible === true, durationFlexible: planner.durationFlexible === true,
      elderly: planner.elderly === true, accessibility: text(planner.accessibility, 500),
      luggage: integer(planner.luggage, 0, 40), meals, dietary: text(planner.dietary, 250),
      ...(preferences.accommodation !== 'No hotel required' && { rooms: integer(planner.rooms, 1, 40), nights: integer(planner.nights, 1, 14) }),
    };
  }
  try {
    await TourismEnquiry.create({
      _id: key, reference: key, userId: req.user.id, status: 'received',
      name: text(body.name ?? `${user.firstName} ${user.lastName}`, 120, true), email: user.email, phone,
      packageId: selected.id, packageTitle: selected.title, preferences,
    });
  } catch (error) {
    if (error.code !== 11000 || !await TourismEnquiry.exists(own)) throw error;
    return res.json({ reference: key });
  }
  res.status(201).json({ reference: key });
}));

router.get('/enquiries/mine', requireAuth, asyncHandler((req, res) => {
  const filter = { userId: req.user.id };
  if (req.query.tour !== undefined) {
    if (typeof req.query.tour !== 'string' || !/^MYT-[A-F0-9]{24}$/.test(req.query.tour)) throw httpError(404, 'Tourism enquiry unavailable.');
    filter._id = req.query.tour;
  } else {
    const today = todayInIndia();
    switch (req.query.state) {
      case 'review': filter.status = { $in: ['received', 'under_review'] }; break;
      case 'quote': filter.status = 'quoted'; filter['quote.validUntil'] = { $gte: today }; break;
      case 'expired': filter.status = 'quoted'; filter['quote.validUntil'] = { $lt: today }; break;
      case 'accepted': filter.status = 'accepted'; break;
      case 'linked': filter.status = 'payment_pending'; break;
      case 'closed': filter.status = { $in: ['declined', 'cancelled'] }; break;
    }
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
  if (!changed && !await TourismEnquiry.exists({ _id: id, userId: req.user.id, 'quote.revision': revision,
    status: decision === 'accepted' ? { $in: ['accepted', 'payment_pending'] } : decision })) {
    throw httpError(409, 'The quotation has expired, changed or already been answered. Refresh your enquiries.');
  }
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

router.get('/admin/enquiries/:reference/draft', admin, asyncHandler(async (req, res) => {
  const entry = await TourismEnquiry.findById(reference(req)).lean();
  if (!entry) throw httpError(404, 'Tourism enquiry unavailable.');
  const [available, setups] = await Promise.all([catalog(), readSetups()]);
  const item = available.packages.find((pack) => pack.id === entry.packageId);
  const p = entry.preferences;
  const items = item?.pricePaise && p.duration === item.days.length && p.adults + p.children <= (setups.get(item.id)?.maxPeople || 4)
    ? [{ label: item.title, amountPaise: item.pricePaise }] : [];
  const extras = setups.get(entry.packageId)?.addons?.filter((extra) => extra.enabled) || [];
  const selectedExtras = new Map(extras.map((extra) => [extra.id, extra]));
  const planner = p.planner;
  if (planner) {
    const serviceIds = [
      { MPV: 'vehicle-mpv', SUV: 'vehicle-suv' }[p.transport],
      { Hindi: 'guide-hindi', English: 'guide-english' }[p.language],
      { Budget: 'hotel-budget', Standard: 'hotel-standard', Premium: 'hotel-premium' }[p.accommodation],
      ...planner.meals,
    ];
    for (const id of serviceIds) {
      const extra = selectedExtras.get(id);
      if (!extra || (extra.kind === 'vehicle' && (extra.capacity < p.adults + p.children ||
          (extra.luggageCapacity != null && extra.luggageCapacity < planner.luggage)))) continue;
      if (extra.kind === 'hotel' && planner.rooms * extra.capacity < p.adults + p.children) continue;
      const quantity = { day: p.duration, 'person-day': p.duration * (p.adults + p.children), 'room-night': planner.rooms * planner.nights }[extra.unit];
      if (quantity) items.push({ label: extra.label + ' × ' + quantity, amountPaise: quantity * extra.amountPaise });
    }
  }
  for (const kind of planner ? [] : ['guide', 'meal', 'vehicle']) {
    const options = extras.filter((extra) => extra.kind === kind);
    const requested = { guide: p.guide === 'Requested', meal: p.meals === true, vehicle: p.transport === 'SUV' }[kind];
    const extra = options[0];
    if (!requested || options.length !== 1 || (kind === 'vehicle' && !/suv/i.test(extra.label))) continue;
    const quantity = { trip: 1, day: p.duration, person: p.adults + p.children, 'person-day': p.duration * (p.adults + p.children) }[extra.unit];
    if (quantity) items.push({ label: extra.label, amountPaise: quantity * extra.amountPaise });
  }
  const tripDetails = planner ? [
    `Area: ${planner.area}. Pace: ${planner.pace}. ${p.duration} day(s)${planner.durationFlexible ? ' (flexible)' : ''}.`,
    `Requested stops: ${p.destinations.map((id) => available.destinations.find((place) => place.id === id)?.title || id).join(', ') || 'Suggest a route'}.`,
    `Travellers: ${p.adults} adults, ${p.children} children. ${planner.group}. ${planner.luggage} standard bags.`,
    planner.elderly && 'Senior travellers in the group.',
    planner.accessibility && 'Accessibility: ' + planner.accessibility,
    planner.rooms && `Stay: ${planner.rooms} room(s) for ${planner.nights} night(s).`,
    planner.meals.length && `Meals: ${planner.meals.map((meal) => meal.slice(5)).join(', ')}. ${planner.dietary}`,
    p.language && 'Guide language: ' + p.language,
    p.budget && 'Budget: ' + p.budget,
    p.special && 'Special requests: ' + p.special,
  ].filter(Boolean).join('\n') : '';
  res.json({ items, journey: [`Requested pickup: ${p.pickup}\nRequested drop-off: ${p.drop}\nVehicle: ${p.transport}\nHotel: ${p.accommodation}\nGuide: ${p.guide}`, tripDetails].filter(Boolean).join('\n').slice(0, 3500),
    terms: setups.get(entry.packageId)?.terms || '',
    note: 'Confirm all arrangements and add charges for any services still missing from this draft.' });
}));

router.put('/admin/enquiries/:reference/quotation', admin, asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (body.servicesConfirmed !== true) throw httpError(400, 'Verify service availability before sending a quotation.');
  const items = array(body.items, 25, (item) => ({
    label: text(item?.label, 160, true), amountPaise: integer(item?.amountPaise, 0, 100000000),
  }));
  const totalPaise = items.reduce((total, item) => total + item.amountPaise, 0);
  if (totalPaise < 100 || totalPaise > 100000000) throw httpError(400, 'Enter an itemized quotation with a valid total.');
  const id = reference(req);
  const entry = await TourismEnquiry.findById(id).lean();
  if (!entry) throw httpError(404, 'Tourism enquiry unavailable.');
  if (body.requestKey !== undefined && (typeof body.requestKey !== 'string' || !uuid.test(body.requestKey))) throw httpError(400, 'Invalid quotation request key.');
  if (body.requestKey && (entry.quote?.requestKey === body.requestKey || entry.quoteHistory?.some((quote) => quote.requestKey === body.requestKey))) return res.sendStatus(204);
  if (Object.hasOwn(body, 'previousRevision') && body.previousRevision !== (entry.quote?.revision || null)) throw httpError(409, 'The quotation changed. Refresh before editing it.');
  const quote = {
    revision: randomUUID(), items, totalPaise, validUntil: futureDate(body.validUntil),
    ...(body.travelDate || entry.preferences.planner?.dateFlexible ? { travelDate: futureDate(body.travelDate) } : {}),
    journey: text(body.journey, 3500, true), terms: text(body.terms, 2000, true),
    inclusions: text(body.inclusions, 1600), exclusions: text(body.exclusions, 1600),
    ...(body.requestKey && { requestKey: body.requestKey }),
    servicesConfirmed: body.servicesConfirmed === true, issuedAt: new Date(),
  };
  const changed = await TourismEnquiry.updateOne({
    _id: id, status: { $in: ['received', 'under_review', 'quoted', 'declined'] },
    'quote.revision': entry.quote?.revision || null,
  }, { $set: { quote, status: 'quoted', quoteHistory: [...(entry.quoteHistory || []), ...(entry.quote ? [entry.quote] : [])] }, $unset: { decisionAt: 1 } });
  if (!changed.matchedCount && body.requestKey && await TourismEnquiry.exists({ _id: id, 'quote.requestKey': body.requestKey })) return res.sendStatus(204);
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
  const date = futureDate(entry.quote.travelDate || entry.preferences.date);
  const settings = await getPaymentSettings();
  const localDemo = typeof MOKSHAYATRA_LOCAL_TOUR_DEMO !== 'undefined' && MOKSHAYATRA_LOCAL_TOUR_DEMO === true &&
    /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(req.get('host') || '') && settings.mode === 'demo';
  if ((!localDemo && settings.mode !== 'live') || !paymentMethods(settings).length) {
    throw httpError(409, 'Live payment details are not configured in Payment settings.');
  }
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
      tourismPricing: { packageId: entry.packageId, items: entry.quote.items, totalPaise: entry.quote.totalPaise,
        terms: entry.quote.terms, journey: entry.quote.journey, inclusions: entry.quote.inclusions, exclusions: entry.quote.exclusions },
      tourismTravel: { pickup: entry.preferences.pickup, drop: entry.preferences.drop, notes: entry.preferences.special },
      payment: { mode: settings.mode, paidAmount: 0, remainingAmount: price, status: 'not_submitted', transfers: [] },
    });
    res.status(201).json({ bookingId: booking.bookingId });
  } catch (error) {
    if (error.code !== 11000 || !await Booking.exists(filter)) throw error;
    res.json({ bookingId: filter.bookingId });
  }
}));

module.exports = router;
