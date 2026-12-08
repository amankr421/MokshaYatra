const express = require('express');
const { createHash } = require('node:crypto');
const { Booking, TourismEnquiry, User } = require('../persistence');
const { catalog, savePackagePrice, text, choice } = require('../services/tourismCatalog');
const { calculate, readSetups, saveSetup, setupFor, shiftDate, standardIds } = require('../services/tourismPricing');
const { getPaymentSettings, paymentMethods } = require('../services/paymentSettings');
const { requireAdminSession } = require('../controllers/adminController');
const { requireAuth } = require('../middleware/auth');
const { tourismLimiter, tourismPreviewLimiter } = require('../middleware/rateLimiters');
const asyncHandler = require('../middleware/asyncHandler');
const httpError = require('../services/httpError');
const checkout = require('../services/tourismCheckout');
const inspectDraft = require('../services/tourismDraft');

const router = express.Router();
const admin = asyncHandler(requireAdminSession);
const bookingIdPattern = /^TOUR-[A-F0-9]{24}$/;
const bookingFilter = { service: 'tourism', ...Booking.activeFilter() };
const limit = 15;
const hash = (value) => createHash('sha256').update(value).digest('hex');

async function priceRequest(fields) {
  const [published, setups] = await Promise.all([catalog(), readSetups()]);
  if (fields.checkout === true) {
    if (!checkout.enabled) throw httpError(503, 'Direct checkout is unavailable.');
    const config = await checkout.settings(published);
    const calculatePrice = () => {
      const item = published.packages.find((entry) => standardIds.has(entry.id) && entry.id === fields.packageId);
      if (!item) throw httpError(404, 'Choose a published tourism package.');
      return { item, price: calculate(item, setupFor(item, setups), fields) };
    };
    const { item, price } = fields.custom ? checkout.customPricing(fields, config, published, setups) : calculatePrice();
    price.inclusions = checkout.bookedInclusions(price);
    price.terms = price.terms.replace(
      'Requests depend on availability, supplier-cost confirmation and staff approval. Prices apply to the stated group and agreed itinerary. Optional services are separate. Payment opens only after approval and you must accept any revised price.',
      'Prices apply to the stated group and agreed itinerary. Optional services are separate. Checkout opens when the selected dates and services can be reserved. Any additional charge after booking requires your agreement.',
    );
    const travel = detailsFor(fields, price);
    checkout.directLocations(travel);
    const resources = checkout.requirements(price, travel);
    const settings = await getPaymentSettings();
    const missing = !config.closed && paymentMethods(settings).length ? await checkout.availability(resources) : [];
    const resourceLabels = new Map([
      ['bookings', 'tour capacity'], ['sedan', 'AC sedan'], ...price.selections.map((service) => [service.id, service.label]),
    ]);
    const missingLabel = missing.length ? (resourceLabels.get(missing[0].resource) || 'selected vehicle') + ' on ' + missing[0].day : '';
    const reason = config.closed ? 'Direct checkout is temporarily closed.'
      : !paymentMethods(settings).length ? 'Payment instructions are currently unavailable.'
      : missing.length ? 'Confirmed capacity is missing for ' + missingLabel + '. Try another date, change an optional service, or request a quote.' : '';
    const payment = checkout.checkoutQuote(price, config);
    return { item, price, travel, resources, reason, mode: settings.mode, payment,
      priceKey: hash(JSON.stringify({ price, travel, payment, mode: settings.mode })) };
  }
  const item = published.packages.find((entry) => standardIds.has(entry.id) && entry.id === fields.packageId);
  if (!item) throw httpError(404, 'Choose a published tourism package.');
  const price = calculate(item, setupFor(item, setups), fields);
  return { item, price, priceKey: hash(JSON.stringify(price)) };
}

function detailsFor(body, price) {
  const name = text(body.name, 120, true);
  const mobile = text(body.phone, 28, true).replace(/[\s()-]/g, '');
  if (!/^\+?[0-9]{7,15}$/.test(mobile)) throw httpError(400, 'Enter a valid contact number.');
  const pickup = text(body.pickup, 180, true), drop = text(body.drop, 180, true);
  const airportPickup = body.airportPickup === true, airportDrop = body.airportDrop === true;
  const airportTrips = Number(airportPickup) + Number(airportDrop);
  const airport = price.selections.find((extra) => extra.kind === 'airport');
  if (airportTrips && (price.selections.some((extra) => extra.kind === 'vehicle') ||
      [pickup, drop].some((location) => /patna|outstation/i.test(location)) ||
      (airport?.id === 'gaya-airport-sedan' && [[pickup, airportPickup], [drop, airportDrop]]
        .some(([location, selected]) => selected && !/\bgaya\b.*\bairport\b/i.test(location))))) {
    throw httpError(400, 'Request a custom quote for upgraded vehicles or airport transfers outside Gaya Airport.');
  }
  if (airportTrips !== (airport?.transfers || 0) ||
      (body.checkout !== true && ((/airport/i.test(pickup) && !airportPickup) || (/airport/i.test(drop) && !airportDrop)))) {
    throw httpError(400, 'Select the configured airport service and match the number of airport transfers to your pickup and drop.');
  }
  return { name, mobile, pickup, drop, airportPickup, airportDrop, luggage: body.luggage, notes: text(body.notes, 650),
    ...(price.selections.some((entry) => entry.kind === 'meal') && { dietary: text(body.dietary, 250) || 'Vegetarian' }),
  };
}

router.get('/standard/options', asyncHandler(async (_req, res) => {
  const [published, setups] = await Promise.all([catalog(), readSetups()]);
  res.json({ packages: published.packages.filter((item) => standardIds.has(item.id)).map((item) => ({ ...item, standard: setupFor(item, setups) })) });
}));

router.post('/checkout/preview', requireAuth, tourismPreviewLimiter, asyncHandler(async (req, res) => {
  if (!checkout.enabled) throw httpError(503, 'Online availability is unavailable.');
  const [published, setups, payment] = await Promise.all([catalog(), readSetups(), getPaymentSettings()]);
  const config = await checkout.settings(published);
  res.set('Cache-Control', 'private, no-store').json(await inspectDraft(req.body || {}, published, setups, config, paymentMethods(payment).length > 0));
}));

router.post('/standard/estimate', requireAuth, tourismLimiter, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const { price, priceKey, payment, reason } = await priceRequest(body);
  if (body.checkout !== true && ['name', 'phone', 'pickup', 'drop', 'airportPickup', 'airportDrop'].some((field) => Object.hasOwn(body, field))) detailsFor(body, price);
  res.json({ ...price, priceKey, ...(payment && { checkout: { ...payment, available: !reason, reason } }) });
}));

router.post('/standard/bookings', requireAuth, tourismLimiter, asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (typeof body.requestKey !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.requestKey)) {
    throw httpError(400, 'Invalid booking request. Refresh and try again.');
  }
  const bookingId = 'TOUR-' + hash(req.user.id + ':standard:' + body.requestKey).slice(0, 24).toUpperCase();
  const own = { bookingId, userId: req.user.id, ...bookingFilter };
  if (await Booking.exists(own)) return res.json({ bookingId });
  if (body.acceptTerms !== true) throw httpError(400, 'Confirm the booking terms before submitting.');
  const [quote, user] = await Promise.all([priceRequest(body), User.findById(req.user.id).lean()]);
  const { price, priceKey, item } = quote;
  if (!user) throw httpError(401, 'Sign in with an active account.');
  if (body.priceKey !== priceKey) throw httpError(409, 'The price or terms changed. Return to the price step and review the updated breakdown.');
  const { name, mobile, ...travel } = detailsFor(body, price);
  const amount = price.totalPaise / 100;
  let hold;
  if (body.checkout === true) {
    if (quote.reason) throw httpError(409, quote.reason);
    const method = choice(body.pay, ['advance', 'full']);
    if (method === 'advance' && quote.payment.advancePaise === null) throw httpError(409, 'Full payment is required for these dates.');
    hold = { expires: checkout.nowSeconds() + checkout.holdSeconds, resources: quote.resources,
      payNowPaise: method === 'advance' ? quote.payment.advancePaise : price.totalPaise,
      balanceDeadline: method === 'advance' ? quote.payment.balanceDeadline : null, method };
  }
  try {
    await Booking.create({
      bookingId, service: 'tourism', userId: req.user.id, tourismStage: hold ? 'payment_requested' : 'requested', tourismPricing: price,
      ...(hold && { tourismCheckout: hold }),
      name, email: user.email, mobile, peopleCount: price.adults + price.children,
      travelDate: new Date(price.date), package: { type: body.custom ? price.items[0].label : item.title, price: amount },
      trip: { pickupPoint: travel.pickup },
      tourismTravel: travel,
      tourismActivity: [{ stage: hold ? 'payment_requested' : 'requested', at: new Date() }],
      payment: { paidAmount: 0, remainingAmount: amount, status: hold ? 'not_submitted' : 'not_requested',
        ...(hold && { mode: quote.mode }), transfers: [] },
    });
  } catch (error) {
    if (String(error.message).includes('TOURISM_CAPACITY_UNAVAILABLE')) throw httpError(409, 'Availability just changed. Choose a different date or request a quote.');
    if (error.code !== 11000 || !await Booking.exists(own)) throw error;
    return res.json({ bookingId });
  }
  res.status(201).json({ bookingId });
}));

router.get('/checkout/options', asyncHandler(async (_req, res) => {
  const [published, setups] = await Promise.all([catalog(), readSetups()]);
  const config = await checkout.settings(published);
  res.json({ custom: checkout.publicProfiles(config, published, setups), closed: config.closed });
}));
router.get('/admin/checkout', admin, asyncHandler(async (_req, res) => res.json(await checkout.settings())));
router.put('/admin/checkout', admin, asyncHandler(async (req, res) => res.json(await checkout.saveSettings(req.body || {}))));
router.get('/admin/availability/:day', admin, asyncHandler(async (req, res) => res.json(await checkout.calendar(req.params.day))));
router.put('/admin/availability/:day', admin, asyncHandler(async (req, res) =>
  res.json(await checkout.saveCalendar(req.params.day, req.body?.capacities, req.body?.endDay))));

function publicTour(booking) {
  const { _id, userId, requestKey, ...data } = booking;
  return data;
}

function paginate(filter, page) {
  return Promise.all([
    Booking.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Booking.countDocuments(filter),
  ]);
}

function pageNumber(value) {
  const page = Number(value ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw httpError(400, 'Choose a valid page.');
  return page;
}

router.get('/standard/bookings/mine', requireAuth, asyncHandler(async (req, res) => {
  const page = pageNumber(req.query.page);
  const [rows, total] = await paginate({ ...bookingFilter, userId: req.user.id }, page);
  res.json({ data: rows.map((item) => {
    const { payment, tourismCheckout, ...rest } = publicTour(item);
    return { ...rest, ...(tourismCheckout && { checkout: {
      expired: !payment.paidAmount && payment.status !== 'pending' && tourismCheckout.expires <= checkout.nowSeconds(),
      balanceDeadline: tourismCheckout.balanceDeadline,
    } }), payment: { status: payment.status, mode: payment.mode, paidAmount: payment.paidAmount, remainingAmount: payment.remainingAmount } };
  }), total, page, limit });
}));

router.patch('/standard/bookings/:bookingId/cancel', requireAuth, tourismLimiter, asyncHandler(async (req, res) => {
  if (!bookingIdPattern.test(req.params.bookingId)) throw httpError(404, 'Booking unavailable.');
  const record = await Booking.findOne({ ...bookingFilter, bookingId: req.params.bookingId, userId: req.user.id });
  if (!record) throw httpError(404, 'Booking unavailable.');
  if (record.tourismStage === 'cancelled' && record.status === 'cancelled') return res.sendStatus(204);
  if (record.tourismCheckout && record.status === 'pending' && record.payment.status !== 'pending' && !record.payment.paidAmount) {
    const update = await Booking.updateOne({ _id: record._id, status: 'pending', 'payment.status': record.payment.status, ...Booking.activeFilter() },
      { $set: { status: 'cancelled', tourismStage: 'cancelled' } });
    if (!update.matchedCount) throw httpError(409, 'The booking changed. Refresh before cancelling.');
    return res.sendStatus(204);
  }
  if (!['requested', 'available', 'offer_pending'].includes(record.tourismStage) || record.status !== 'pending' || record.payment.mode) {
    throw httpError(409, 'Contact support for cancellation after payment has been requested.');
  }
  await move(record, 'cancelled', 'cancelled');
  res.sendStatus(204);
}));

async function move(record, stage, status, payment) {
  const filter = { _id: record._id, tourismStage: record.tourismStage, status: record.status, ...Booking.activeFilter() };
  const changed = await Booking.updateOne(filter, { $set: {
    tourismStage: stage, status,
    ...(payment && { payment }),
    tourismActivity: [...(record.tourismActivity || []), { stage, at: new Date() }],
  } });
  if (!changed.matchedCount) {
    if (await Booking.exists({ _id: record._id, tourismStage: stage, status, ...Booking.activeFilter() })) return;
    throw httpError(409, 'The booking changed. Refresh and try again.');
  }
}

router.get('/admin/overview', admin, asyncHandler(async (_req, res) => {
  const [enquiries, quotations, approvals, payments, confirmed, upcoming, balance, completed, cancelled] = await Promise.all([
    TourismEnquiry.countDocuments({ status: { $in: ['received', 'under_review'] } }),
    TourismEnquiry.countDocuments({ status: 'quoted', 'quote.validUntil': { $gte: shiftDate(0) } }),
    Booking.countDocuments({ ...bookingFilter, tourismStage: 'requested', status: 'pending' }),
    Booking.countDocuments({ ...bookingFilter, 'payment.status': 'pending' }),
    Booking.countDocuments({ ...bookingFilter, status: 'confirmed' }),
    Booking.countDocuments({ ...bookingFilter, status: 'confirmed', travelDate: { $gte: new Date(shiftDate(0)) } }),
    Booking.countDocuments({ ...bookingFilter, status: { $in: ['confirmed', 'completed'] }, 'payment.remainingAmount': { $gt: 0 } }),
    Booking.countDocuments({ ...bookingFilter, status: 'completed' }),
    Booking.countDocuments({ ...bookingFilter, status: 'cancelled' }),
  ]);
  res.json({ enquiries, quotations, approvals, payments, confirmed, upcoming, balance, completed, cancelled });
}));

router.get('/admin/bookings', admin, asyncHandler(async (req, res) => {
  const page = pageNumber(req.query.page);
  const search = text(req.query.search, 100);
  const stage = choice(req.query.stage, ['active', 'requested', 'available', 'offer_pending', 'payment_requested', 'rejected', 'confirmed', 'completed', 'cancelled', 'payments', 'balance', 'upcoming'], '');
  const filter = { ...bookingFilter };
  if (search) {
    const expression = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = ['bookingId', 'name', 'email', 'package.type'].map((key) => ({ [key]: expression }));
  }
  if (stage === 'payments') {
    filter.status = { $in: ['pending', 'contacted', 'confirmed', 'completed'] };
    filter['payment.status'] = 'pending';
  } else if (stage === 'active') {
    filter.status = { $in: ['pending', 'contacted'] };
    filter.tourismStage = { $ne: 'rejected' };
  } else if (stage === 'balance' || stage === 'upcoming') {
    filter.status = stage === 'balance' ? { $in: ['confirmed', 'completed'] } : 'confirmed';
    if (stage === 'balance') filter['payment.remainingAmount'] = { $gt: 0 };
    else filter.travelDate = { $gte: new Date(shiftDate(0)) };
  } else if (['confirmed', 'completed', 'cancelled'].includes(stage)) filter.status = stage;
  else if (stage) { filter.tourismStage = stage; filter.status = 'pending'; }
  const [rows, total] = await paginate(filter, page);
  res.json({ data: rows.map(publicTour), total, page, limit });
}));

router.patch('/admin/bookings/:bookingId/availability', admin, asyncHandler(async (req, res) => {
  if (!bookingIdPattern.test(req.params.bookingId)) throw httpError(404, 'Booking unavailable.');
  const action = choice(req.body?.action, ['available', 'rejected', 'payment_requested']);
  const record = await Booking.findOne({ ...bookingFilter, bookingId: req.params.bookingId });
  if (!record?.tourismStage) throw httpError(404, 'Standard tourism booking unavailable.');
  if (record.tourismStage === action) return res.sendStatus(204);
  const canMove = action === 'payment_requested' ? record.tourismStage === 'available' : record.tourismStage === 'requested';
  if (record.status !== 'pending' || !canMove) throw httpError(409, 'This action is unavailable for the current booking status.');
  if (action !== 'rejected' && shiftDate(0) > new Date(record.travelDate).toISOString().slice(0, 10)) throw httpError(409, 'The travel date has passed.');
  let payment;
  if (action === 'payment_requested') {
    const settings = await getPaymentSettings();
    if (!paymentMethods(settings).length) throw httpError(409, 'Enable a payment method in Payment settings before requesting payment.');
    payment = { mode: settings.mode, paidAmount: 0, remainingAmount: record.package.price, status: 'not_submitted', transfers: [] };
  }
  await move(record, action, 'pending', payment);
  res.sendStatus(204);
}));

async function offerBooking(req, owner) {
  if (!bookingIdPattern.test(req.params.bookingId)) throw httpError(404, 'Booking unavailable.');
  const record = await Booking.findOne({ ...bookingFilter, bookingId: req.params.bookingId, ...(owner && { userId: req.user.id }) });
  if (!record?.tourismPricing?.totalPaise || !record.tourismStage) throw httpError(404, 'Standard tourism booking unavailable.');
  if (record.status !== 'pending' || record.payment.mode || shiftDate(0) > new Date(record.travelDate).toISOString().slice(0, 10)) {
    throw httpError(409, 'The booking can no longer be modified.');
  }
  return record;
}

router.post('/admin/bookings/:bookingId/price-offer', admin, asyncHandler(async (req, res) => {
  const record = await offerBooking(req);
  const totalPaise = req.body?.totalPaise;
  if (!Number.isSafeInteger(totalPaise) || totalPaise < 100 || totalPaise > 100000000 || totalPaise === record.tourismPricing.totalPaise) {
    throw httpError(400, 'Enter a revised total different from the original estimate.');
  }
  const reason = text(req.body?.reason, 650, true);
  if (!['requested', 'available'].includes(record.tourismStage) || record.tourismPriceOffer) throw httpError(409, 'A revised offer cannot be sent for this booking.');
  const revision = hash(record.bookingId + ':' + totalPaise + ':' + reason);
  const result = await Booking.updateOne({ _id: record._id, tourismStage: record.tourismStage, status: 'pending', ...Booking.activeFilter() }, { $set: {
    tourismStage: 'offer_pending', tourismPriceOffer: { revision, totalPaise, reason, offeredAt: new Date() },
    tourismActivity: [...(record.tourismActivity || []), { stage: 'offer_pending', at: new Date() }],
  } });
  if (!result.matchedCount) throw httpError(409, 'The booking changed. Refresh and try again.');
  res.sendStatus(204);
}));

router.post('/standard/bookings/:bookingId/price-offer', requireAuth, tourismLimiter, asyncHandler(async (req, res) => {
  const record = await offerBooking(req, true);
  const offer = record.tourismPriceOffer;
  if (!offer || offer.revision !== req.body?.revision || req.body?.accept !== true) throw httpError(409, 'Review the current price offer and explicitly accept it.');
  if (offer.acceptedAt) return res.sendStatus(204);
  if (record.tourismStage !== 'offer_pending') throw httpError(409, 'This price offer is unavailable.');
  const amount = offer.totalPaise / 100;
  const changed = await Booking.updateOne({
    _id: record._id, tourismStage: 'offer_pending', status: 'pending', 'tourismPriceOffer.revision': offer.revision, ...Booking.activeFilter(),
  }, { $set: {
    tourismStage: 'available', 'tourismPriceOffer.acceptedAt': new Date(), 'package.price': amount, 'payment.remainingAmount': amount,
    tourismActivity: [...(record.tourismActivity || []), { stage: 'offer_accepted', at: new Date() }],
  } });
  if (!changed.matchedCount && !await Booking.exists({ _id: record._id, 'tourismPriceOffer.revision': offer.revision, 'tourismPriceOffer.acceptedAt': { $ne: null } })) {
    throw httpError(409, 'The booking changed. Refresh and try again.');
  }
  res.sendStatus(204);
}));

router.get('/admin/pricing', admin, asyncHandler(async (_req, res) => {
  const [all, setups] = await Promise.all([catalog(true), readSetups()]);
  res.json({ packages: all.packages.filter((item) => standardIds.has(item.id))
    .map((item) => ({ ...item, standard: setupFor(item, setups, true) })) });
}));

router.put('/admin/pricing/:id', admin, asyncHandler(async (req, res) => {
  if (!standardIds.has(req.params.id)) throw httpError(404, 'Package unavailable.');
  res.json({ data: await saveSetup(req.params.id, req.body) });
}));

router.patch('/admin/pricing/:id/package', admin, asyncHandler(async (req, res) => {
  if (!standardIds.has(req.params.id)) throw httpError(404, 'Package unavailable.');
  res.json({ data: await savePackagePrice(req.params.id, req.body) });
}));

module.exports = router;
