const { createHash, randomUUID } = require('crypto');
const jwt = require('jsonwebtoken');
const { Booking, Enquiry, RetiredPaymentReference, User } = require('../persistence');
const packages = require('../config/packages');
const httpError = require('../services/httpError');
const { getPaymentSettings, updatePaymentSettings, paymentMethods, instructions } = require('../services/paymentSettings');
const { streamReceipt, streamConfirmation } = require('../services/paymentReceipt');
const { workersAi } = require('../services/workersAi');

const REQUEST_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REFERENCE = /^[A-Z0-9]{8,35}$/;
const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const indiaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const TRIP_FIELDS = {
  pickupPoint: 180, pickupTime: 80, hotelName: 180, hotelAddress: 300, hotelBookingRef: 100, hotelPhotoUrl: 500,
  cabType: 100, cabPhotoUrl: 500, driverName: 120, driverPhone: 32, vehicleNumber: 32,
  ritualTime: 80, priestName: 120, ritualMeetingPoint: 180, dayOne: 600, dayTwo: 600, operatorNote: 600,
};
const STATUS_TRANSITIONS = {
  pending: ['contacted', 'confirmed', 'cancelled'],
  contacted: ['confirmed', 'cancelled'],
  confirmed: ['completed'],
  completed: [],
  cancelled: [],
};

function bookingPaymentMode(booking) {
  if (booking.tourismStage && booking.tourismStage !== 'payment_requested') return null;
  return booking.payment.mode || (booking.payment.upiId ? 'live' : null);
}

function checkoutPayment(booking) {
  const checkout = booking.tourismCheckout;
  if (!checkout) return null;
  const paid = verifiedAmount(booking);
  const expired = !paid && booking.payment.status !== 'pending' && checkout.expires * 1000 <= Date.now();
  return { method: checkout.method, expires: checkout.expires, expired, balanceDeadline: checkout.balanceDeadline,
    dueNow: expired || booking.status === 'cancelled' ? 0 : paid ? remainingAmount(booking) : checkout.payNowPaise / 100 };
}

const visibleToCustomer = () => ({ ...Booking.activeFilter(), customerArchivedAt: { $exists: false } });
const cancellationThreadId = (booking) => createHash('sha256').update('customer-cancellation:' + String(booking._id)).digest('hex').slice(0, 24);

function customerBookingActions(booking) {
  const { payment, status, tourismStage } = booking;
  const trip = booking.trip || {};
  const archived = !!booking.customerArchivedAt;
  const open = ['pending', 'contacted', 'confirmed'].includes(status) && tourismStage !== 'rejected' && !archived;
  const underVerification = payment.status === 'pending' || payment.transfers?.some((transfer) => transfer.status === 'pending');
  const reportedPayment = Number(payment.paidAmount) > 0 || verifiedAmount(booking) > 0 ||
    ['approved', 'partial', 'rejected'].includes(payment.status) || !!payment.transfers?.length;
  const cleanPaymentRecord = Array.isArray(payment.transfers) && !reportedPayment && !underVerification;
  const commitment = status === 'confirmed' || !!booking.tourismReference ||
    !!(trip.hotelName || trip.hotelBookingRef || trip.vehicleNumber || trip.driverName || trip.driverPhone ||
      trip.pickupTime || trip.priestName || trip.ritualTime);
  const awaitingPayment = cleanPaymentRecord && (bookingPaymentMode(booking) || checkoutPayment(booking)?.expired) &&
    ['not_submitted', 'not_requested'].includes(payment.status);
  return {
    delete: Boolean(open && !commitment && awaitingPayment),
    cancel: Boolean(open && !commitment && cleanPaymentRecord && !awaitingPayment &&
      (!tourismStage || ['requested', 'available', 'offer_pending'].includes(tourismStage))),
    requestCancellation: Boolean(open && !underVerification && (reportedPayment || commitment)),
    underVerification: Boolean(underVerification),
  };
}

function paymentReferenceDigest(reference) {
  return createHash('sha256').update(reference.trim().toUpperCase()).digest('hex');
}

function issueBookingAccess(booking) {
  return jwt.sign({ bookingId: booking.bookingId }, process.env.JWT_SECRET, {
    audience: 'booking-payment', expiresIn: '365d', algorithm: 'HS256',
  });
}

async function paymentInstructions(booking, settings) {
  const mode = bookingPaymentMode(booking);
  if (!mode || mode !== settings.mode || booking.status === 'cancelled' || remainingAmount(booking) <= 0 || checkoutPayment(booking)?.expired) return null;
  return instructions(settings, booking, checkoutPayment(booking)?.dueNow);
}

function publicBooking(booking) {
  return {
    bookingId: booking.bookingId,
    ...(booking.service === 'tourism' && { service: booking.service, tourismReference: booking.tourismReference, tourismStage: booking.tourismStage }),
    ...(booking.tourismCheckout && { checkout: checkoutPayment(booking) }),
    actions: customerBookingActions(booking),
    ...(booking.tourismPricing && { tourismPricing: booking.tourismPricing,
      tourismTravel: booking.tourismTravel, tourismActivity: booking.tourismActivity, tourismPriceOffer: booking.tourismPriceOffer }),
    travelDate: booking.travelDate,
    peopleCount: booking.peopleCount,
    package: booking.package,
    status: booking.status,
    createdAt: booking.createdAt,
    payment: {
      mode: bookingPaymentMode(booking),
      paidAmount: verifiedAmount(booking),
      remainingAmount: remainingAmount(booking),
      status: booking.payment.transfers ? booking.payment.status : 'unverified',
    },
  };
}

function verifiedAmount(booking) {
  return (booking.payment.transfers || [])
    .filter((transfer) => transfer.status === 'approved')
    .reduce((sum, transfer) => sum + transfer.amountPaise, 0) / 100;
}

function remainingAmount(booking) {
  return (Math.round(booking.package.price * 100) - Math.round(verifiedAmount(booking) * 100)) / 100;
}

function hasConfirmation(booking) {
  return ['confirmed', 'completed'].includes(booking.status) &&
    (booking.payment.transfers || []).some((transfer) => transfer.status === 'approved');
}

function adminBooking(booking) {
  const data = booking.toJSON();
  data.payment.status = booking.payment.transfers ? booking.payment.status : 'unverified';
  if (!booking.payment.transfers && booking.payment.paidAmount > 0) {
    data.payment.legacyReportedAmount = booking.payment.paidAmount;
  }
  data.payment.paidAmount = verifiedAmount(booking);
  data.payment.remainingAmount = remainingAmount(booking);
  delete data.payment.verifiedReferences;
  return data;
}

function readBookingRequest(body, customer) {
  const { requestKey, packageType, travelDate, peopleCount } = body || {};
  const name = [customer.firstName, customer.lastName].join(' ').trim();
  const email = customer.email.trim().toLowerCase();
  const mobile = customer.phone.trim().replace(/[\s()-]/g, '');
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^(?:\+91)?[6-9][0-9]{9}$/.test(mobile)) {
    throw httpError(400, 'Your account needs a valid name, email address and Indian mobile number. Contact support to update your profile.');
  }
  if (typeof requestKey !== 'string' || !REQUEST_KEY.test(requestKey)) throw httpError(400, 'Invalid booking request key.');
  if (typeof packageType !== 'string' || !Object.hasOwn(packages, packageType)) throw httpError(400, 'Select a valid package.');
  if (!Number.isInteger(peopleCount) || peopleCount < 1 || peopleCount > 10) throw httpError(400, 'Enter between 1 and 10 travellers.');
  if (typeof travelDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(travelDate) || travelDate < indiaDate.format(new Date())) {
    throw httpError(400, 'Choose today or a future travel date.');
  }
  const date = new Date(travelDate);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== travelDate) throw httpError(400, 'Choose a valid travel date.');
  return { requestKey, name, email, mobile, travelDate: date, peopleCount, package: { type: packageType, price: packages[packageType] * peopleCount } };
}

async function bookingCreated(res, booking, status, settings) {
  const payment = await paymentInstructions(booking, settings);
  return res.status(status).json({
    success: true,
    data: publicBooking(booking),
    bookingAccess: booking.userId ? null : issueBookingAccess(booking),
    payment,
    upiId: payment?.upi || null,
  });
}

async function getBookingConfig(req, res) {
  const settings = await getPaymentSettings();
  const methods = paymentMethods(settings);
  res.json({
    packages,
    paymentMode: settings.mode,
    paymentMethods: methods,
    manualUpiEnabled: methods.includes('upi'),
    customerAccounts: process.env.PUBLIC_CUSTOMER_ACCOUNTS !== 'false',
    aiEnabled: process.env.AI_ENABLED === 'true',
    ...(workersAi.getStore() && { aiProvider: 'cloudflare' }),
  });
}

async function createBooking(req, res) {
  const userId = req.user.id;
  const customer = await User.findById(userId).select('firstName lastName email phone').lean();
  if (!customer) throw httpError(401, 'Sign in with an active account to book.');
  const fields = readBookingRequest(req.body, customer);
  const settings = await getPaymentSettings();
  const wantsPayment = req.body.payByTransfer === true || req.body.payByUpi === true;
  if (wantsPayment && !paymentMethods(settings).length) throw httpError(409, 'Advance payments are currently unavailable.');
  try {
    const booking = await Booking.create({
      ...fields,
      userId,
      bookingId: 'MY-' + randomUUID().replaceAll('-', '').toUpperCase(),
      payment: {
        paidAmount: 0, remainingAmount: fields.package.price,
        status: wantsPayment ? 'not_submitted' : 'not_requested',
        transfers: [],
        mode: wantsPayment ? settings.mode : undefined,
      },
    });
    return bookingCreated(res, booking, 201, settings);
  } catch (error) {
    if (error.code !== 11000 || !error.keyPattern?.requestKey) throw error;
    const booking = await Booking.findOne({ requestKey: fields.requestKey, status: { $ne: 'cancelled' }, ...visibleToCustomer() });
    if (!booking || String(booking.userId) !== userId) {
      throw httpError(409, 'This booking attempt is already in use.');
    }
    return bookingCreated(res, booking, 200, settings);
  }
}

function pagination(req) {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 25);
  if (!Number.isInteger(page) || page < 1 || page > 10000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw httpError(400, 'Invalid page or page size.');
  }
  return { page, limit };
}

function dateFilter({ from, to }) {
  if (!from && !to) return {};
  function parse(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw httpError(400, 'Enter a valid report date.');
    const result = new Date(value + 'T00:00:00+05:30');
    if (!Number.isFinite(result.getTime()) || indiaDate.format(result) !== value) throw httpError(400, 'Enter a valid report date.');
    return result;
  }
  if (from && to && from > to) throw httpError(400, 'The end date must be after the start date.');
  return { createdAt: { ...(from ? { $gte: parse(from) } : {}), ...(to ? { $lt: new Date(parse(to).getTime() + 86400000) } : {}) } };
}

function searchFilter(query, fields) {
  if (typeof query !== 'string' || !query.trim()) return {};
  const escaped = query.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(escaped, 'i');
  return { $or: fields.map((field) => ({ [field]: pattern })) };
}

async function listBookings(req, res, filter, serialize, sort = { createdAt: -1, _id: -1 }) {
  const { page, limit } = pagination(req);
  const [bookings, total] = await Promise.all([
    Booking.find(filter).sort(sort).skip((page - 1) * limit).limit(limit),
    Booking.countDocuments(filter),
  ]);
  res.json({ success: true, data: bookings.map(serialize), total, page, limit });
}

async function getAllBookings(req, res) {
  const { search, status, paymentStatus } = req.query;
  const filter = {
    ...Booking.activeFilter(),
    service: req.query.service === 'tourism' ? 'tourism' : { $ne: 'tourism' },
    ...dateFilter(req.query),
    ...searchFilter(search, ['bookingId', 'name', 'mobile', 'email', 'payment.transfers.reference']),
  };
  if (typeof status === 'string' && Object.hasOwn(STATUS_TRANSITIONS, status)) filter.status = status;
  if (['pending', 'approved', 'partial', 'rejected', 'not_submitted', 'not_requested'].includes(paymentStatus)) {
    filter['payment.status'] = paymentStatus;
  }
  if (paymentStatus === 'balance_due') {
    filter.status = { $in: ['confirmed', 'completed'] };
    filter['payment.remainingAmount'] = { $gt: 0 };
  }
  await listBookings(req, res, filter, adminBooking);
}

async function getDeletedBookings(req, res) {
  await listBookings(req, res, {
    deletedAt: { $exists: true },
    purgeAt: { $gt: new Date() },
    ...searchFilter(req.query.search, ['bookingId', 'name', 'mobile', 'email', 'payment.transfers.reference']),
  }, adminBooking, { deletedAt: -1, _id: -1 });
}

async function trashBooking(req, res) {
  const booking = await Booking.findOne({ bookingId: req.params.bookingId, ...Booking.activeFilter() })
    .select('+payment.verifiedReferences');
  if (!booking) throw httpError(404, 'Active booking not found.');
  if (booking.tourismCheckout) throw httpError(409, 'Direct tourism bookings must stay in their booking history.');

  const references = new Set(booking.payment.verifiedReferences || []);
  if (bookingPaymentMode(booking) !== 'demo') {
    for (const transfer of booking.payment.transfers || []) {
      if (transfer.status === 'approved') references.add(transfer.reference);
    }
  }
  if (references.size) {
    await RetiredPaymentReference.bulkWrite([...references].map((reference) => {
      const _id = paymentReferenceDigest(reference);
      return { updateOne: { filter: { _id }, update: { $setOnInsert: { _id } }, upsert: true } };
    }));
  }

  booking.deletedAt = new Date();
  booking.deletedBy = req.admin.id;
  booking.purgeAt = new Date(booking.deletedAt.getTime() + TRASH_RETENTION_MS);
  await saveBooking(booking);
  res.sendStatus(204);
}

async function restoreBooking(req, res) {
  const restored = await Booking.findOneAndUpdate(
    { bookingId: req.params.bookingId, deletedAt: { $exists: true }, purgeAt: { $gt: new Date() } },
    { $unset: { deletedAt: 1, deletedBy: 1, purgeAt: 1 }, $inc: { __v: 1 } },
  );
  if (!restored) throw httpError(404, 'This deleted booking is unavailable or has expired.');
  res.sendStatus(204);
}

async function getBookingStats(req, res) {
  const filter = { ...Booking.activeFilter(), service: { $ne: 'tourism' }, ...dateFilter(req.query) };
  if (Booking.stats) return res.json({ data: await Booking.stats(filter) });
  const [stats] = await Booking.aggregate([
    { $match: filter },
    { $group: {
      _id: null,
      totalBookings: { $sum: 1 },
      totalRevenue: { $sum: { $cond: [
        { $and: [{ $isArray: '$payment.transfers' }, { $ne: ['$payment.mode', 'demo'] }] }, '$payment.paidAmount', 0,
      ] } },
      demoRevenue: { $sum: { $cond: [
        { $and: [{ $isArray: '$payment.transfers' }, { $eq: ['$payment.mode', 'demo'] }] }, '$payment.paidAmount', 0,
      ] } },
      pendingPayments: { $sum: { $cond: [
        { $and: [{ $isArray: '$payment.transfers' }, { $eq: ['$payment.status', 'pending'] }] }, 1, 0,
      ] } },
      outstandingBalance: { $sum: { $cond: [
        { $and: [
          { $in: ['$status', ['confirmed', 'completed']] }, { $ne: ['$payment.mode', 'demo'] },
          { $gt: ['$payment.remainingAmount', 0] },
        ] }, '$payment.remainingAmount', 0,
      ] } },
      demoOutstandingBalance: { $sum: { $cond: [
        { $and: [
          { $in: ['$status', ['confirmed', 'completed']] }, { $eq: ['$payment.mode', 'demo'] },
          { $gt: ['$payment.remainingAmount', 0] },
        ] }, '$payment.remainingAmount', 0,
      ] } },
    } },
    { $project: { _id: 0 } },
  ]);
  res.json({ data: stats || {
    totalBookings: 0, totalRevenue: 0, pendingPayments: 0, outstandingBalance: 0,
    demoRevenue: 0, demoOutstandingBalance: 0,
  } });
}

async function getCustomers(req, res) {
  const { page, limit } = pagination(req);
  const filter = { ...Booking.activeFilter(), ...searchFilter(req.query.search, ['name', 'email', 'mobile']) };
  if (Booking.customers) return res.json({ success: true, ...await Booking.customers(filter, page, limit), page, limit });
  const [result] = await Booking.aggregate([
    { $match: filter },
    { $sort: { createdAt: -1, _id: -1 } },
    { $group: {
      _id: '$email',
      name: { $first: '$name' }, email: { $first: '$email' }, mobile: { $first: '$mobile' },
      lastBookingAt: { $first: '$createdAt' }, bookings: { $sum: 1 },
    } },
    { $sort: { lastBookingAt: -1, _id: 1 } },
    { $facet: { data: [{ $skip: (page - 1) * limit }, { $limit: limit }], counts: [{ $count: 'total' }] } },
  ]);
  res.json({ success: true, data: result?.data || [], total: result?.counts[0]?.total || 0, page, limit });
}

async function getMyBookings(req, res) {
  if (req.query.service === 'all') {
    return listBookings(req, res, { userId: req.user.id, ...visibleToCustomer() }, (booking) => {
      const { tourismPricing, tourismTravel, tourismActivity, tourismPriceOffer, ...summary } = publicBooking(booking);
      const transfers = booking.payment.transfers || [];
      return {
        ...summary,
        duration: tourismPricing?.duration || (booking.trip?.dayTwo ? 2 : booking.trip?.dayOne ? 1 : null),
        packageId: tourismPricing?.packageId,
        updatedAt: booking.updatedAt,
        payment: {
          ...summary.payment,
          pendingAmount: transfers.filter((transfer) => transfer.status === 'pending').reduce((sum, transfer) => sum + transfer.amountPaise, 0) / 100,
          receiptCount: transfers.filter((transfer) => transfer.status === 'approved').length,
          confirmation: hasConfirmation(booking),
        },
      };
    });
  }
  await listBookings(req, res, { userId: req.user.id, service: { $ne: 'tourism' }, ...visibleToCustomer() }, publicBooking);
}

async function getBookingById(req, res) {
  const booking = await Booking.findOne({ bookingId: req.params.bookingId, userId: req.user.id, ...visibleToCustomer() });
  if (!booking) throw httpError(404, 'Booking not found.');
  const data = publicBooking(booking);
  const thread = data.actions.requestCancellation
    ? await Enquiry.exists({ _id: cancellationThreadId(booking), userId: req.user.id }) : null;
  res.json({ success: true, data: {
    ...data,
    ...(thread && { cancellationThread: cancellationThreadId(booking) }),
    traveller: { name: booking.name, email: booking.email, mobile: booking.mobile },
    trip: booking.trip || {},
    statusHistory: booking.statusHistory.map(({ status, changedAt }) => ({ status, changedAt })),
    payment: {
      ...data.payment,
      transfers: (booking.payment.transfers || []).map((transfer) => ({
        id: transfer.id, reference: transfer.reference, amountPaise: transfer.amountPaise,
        method: transfer.method || 'upi', status: transfer.status, submittedAt: transfer.submittedAt,
        reviewedAt: transfer.reviewedAt, reason: transfer.reason, receiptNumber: transfer.receipt?.number,
      })),
    },
  } });
}

async function closeCustomerBooking(req, res, archive, legacyTourism = false) {
  const booking = await Booking.findOne({
    bookingId: req.params.bookingId, userId: req.user.id, ...Booking.activeFilter(),
    ...(legacyTourism && { service: 'tourism' }),
  }).select('+payment.verifiedReferences');
  if (!booking) throw httpError(404, 'Booking not found.');
  if (archive ? booking.customerArchivedAt : booking.status === 'cancelled') return res.sendStatus(204);
  const actions = customerBookingActions(booking);
  if (actions.underVerification) throw httpError(409, 'This transfer is awaiting verification. Contact support for help with this booking.');
  if (archive ? !actions.delete : !actions.cancel && !(legacyTourism && actions.delete)) {
    throw httpError(409, archive ? 'This booking is no longer eligible for deletion. Open the trip for available options.' :
      'This booking cannot be cancelled directly. Open the trip for available options.');
  }
  const changedAt = new Date();
  booking.status = 'cancelled';
  if (booking.tourismStage) booking.tourismStage = 'cancelled';
  booking.statusHistory = [...(booking.statusHistory || []), { status: 'cancelled', changedAt, changedBy: req.user.id, actor: 'customer' }];
  if (archive) booking.customerArchivedAt = changedAt;
  // The version check also guards transfer submissions. D1 releases inventory on this same status update.
  await saveBooking(booking);
  return res.sendStatus(204);
}

async function deleteOwnBooking(req, res) { return closeCustomerBooking(req, res, true); }
async function cancelOwnRequest(req, res) { return closeCustomerBooking(req, res, false); }
async function cancelOwnTourRequest(req, res) { return closeCustomerBooking(req, res, false, true); }

async function requestOwnCancellation(req, res) {
  const booking = await Booking.findOne({ bookingId: req.params.bookingId, userId: req.user.id, ...visibleToCustomer() });
  if (!booking) throw httpError(404, 'Booking not found.');
  const _id = cancellationThreadId(booking);
  const filter = { _id, userId: req.user.id };
  if (await Enquiry.exists(filter)) return res.json({ thread: _id });
  if (!customerBookingActions(booking).requestCancellation) {
    throw httpError(409, 'This booking is no longer eligible for a cancellation request. Contact support for help.');
  }
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length > 1200) throw httpError(400, 'Keep the cancellation note within 1,200 characters.');
  const message = `Cancellation request for booking ${booking.bookingId}\nTravel date: ${indiaDate.format(new Date(booking.travelDate))}` +
    (reason ? '\n\n' + reason : '');
  const createdAt = new Date();
  try {
    await Enquiry.create({ ...filter, name: booking.name, email: booking.email, message, createdAt, lastActivityAt: createdAt, replies: [], replyCount: 0 });
    return res.status(201).json({ thread: _id });
  } catch (error) {
    if (error.code !== 11000 || !await Enquiry.exists(filter)) throw error;
    return res.json({ thread: _id });
  }
}

function canUseBookingAccess(req) {
  const access = req.get('X-Booking-Access');
  if (!access) return false;
  try {
    const claims = jwt.verify(access, process.env.JWT_SECRET, { audience: 'booking-payment', algorithms: ['HS256'] });
    return claims.bookingId === req.params.bookingId;
  } catch {
    return false;
  }
}

async function accessiblePayment(req) {
  const filter = { bookingId: req.params.bookingId, ...visibleToCustomer() };
  const legacyAccess = canUseBookingAccess(req);
  if (req.user && legacyAccess) filter.$or = [{ userId: req.user.id }, { userId: null }];
  else if (req.user) filter.userId = req.user.id;
  else if (!legacyAccess) throw httpError(401, 'Sign in to manage your booking payment.');
  else filter.userId = null;
  const booking = await Booking.findOne(filter);
  if (!booking && !req.user) throw httpError(401, 'Sign in to manage your booking payment.');
  if (!booking) throw httpError(404, 'Booking not found.');
  return booking;
}

async function saveBooking(booking) {
  try {
    await booking.save();
  } catch (error) {
    if (error.name === 'VersionError') throw httpError(409, 'The booking changed. Refresh or retry.');
    if (String(error.message).includes('TOURISM_HOLD_EXPIRED')) throw httpError(409, 'Your reservation hold expired. Contact support if you already transferred money.');
    if (String(error.message).includes('TOURISM_TRANSFER_DUPLICATE')) throw httpError(409, 'This transaction reference is already linked to a booking.');
    if (error.code === 11000 && error.keyPattern?.['payment.verifiedReferences']) {
      throw httpError(409, 'This UPI reference has already been verified for another booking.');
    }
    throw error;
  }
}

async function submitTransfer(req, res) {
  if (!req.user && !canUseBookingAccess(req)) throw httpError(401, 'Sign in to manage your booking payment.');
  const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim().toUpperCase() : '';
  const amountPaise = req.body?.amountPaise;
  const method = req.body?.method ?? 'upi';
  if (!REFERENCE.test(reference)) throw httpError(400, 'Enter the transaction reference (8–35 letters or digits).');
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) throw httpError(400, 'Enter an amount of at least ₹1.');
  const booking = await accessiblePayment(req);
  const existing = booking.payment.transfers?.find((transfer) => transfer.reference === reference && transfer.status !== 'rejected');
  if (existing && existing.amountPaise === amountPaise && (existing.method || 'upi') === method) {
    return res.json({ success: true, data: publicBooking(booking) });
  }
  const settings = await getPaymentSettings();
  if (!bookingPaymentMode(booking) || bookingPaymentMode(booking) !== settings.mode || booking.status === 'cancelled' || !Array.isArray(booking.payment.transfers)) {
    throw httpError(409, 'Payment submissions are unavailable for this booking. Contact support with your booking ID if you have already transferred money.');
  }
  const direct = checkoutPayment(booking);
  if (direct?.expired) throw httpError(409, 'Your reservation hold expired. Contact support if you already transferred money.');
  if (!paymentMethods(settings).includes(method)) throw httpError(400, 'Choose an available payment method.');
  if (existing || booking.payment.transfers.some((transfer) => transfer.status === 'pending')) {
    throw httpError(409, 'A payment is already awaiting review or this reference has been used.');
  }
  if (amountPaise > Math.round(remainingAmount(booking) * 100)) throw httpError(400, 'The amount exceeds the outstanding balance.');
  if (direct && amountPaise !== Math.round(direct.dueNow * 100)) throw httpError(400, 'Enter the exact amount due for this payment.');
  if (!direct && booking.tourismStage && amountPaise !== Math.round(remainingAmount(booking) * 100)) throw httpError(400, 'Enter the full outstanding amount for this standard tourism booking.');
  if (booking.payment.transfers.length >= 20) throw httpError(409, 'Contact support to review this booking.');
  booking.payment.transfers.push({ reference, amountPaise, method, status: 'pending', submittedAt: new Date() });
  booking.payment.status = 'pending';
  await saveBooking(booking);
  return res.status(201).json({ success: true, data: publicBooking(booking) });
}

async function getPaymentSummary(req, res) {
  const booking = await accessiblePayment(req);
  const payment = await paymentInstructions(booking, await getPaymentSettings());
  return res.json({
    success: true,
    data: publicBooking(booking),
    bookingAccess: booking.userId ? null : issueBookingAccess(booking),
    payment,
    upiId: payment?.upi || null,
  });
}

async function reviewTransfer(req, res) {
  const { decision, reason } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) throw httpError(400, 'Invalid payment decision.');
  const note = typeof reason === 'string' ? reason.trim() : '';
  if (decision === 'rejected' && (!note || note.length > 300)) throw httpError(400, 'Enter a rejection reason of up to 300 characters.');
  const booking = await Booking.findOne({ bookingId: req.params.bookingId, ...Booking.activeFilter() }).select('+payment.verifiedReferences');
  if (!booking) throw httpError(404, 'Booking not found.');
  const transfer = booking.payment.transfers?.id(req.params.transferId);
  if (!transfer) throw httpError(404, 'Payment submission not found.');
  if (transfer.status === decision) return res.json({ success: true, data: adminBooking(booking) });
  if (transfer.status !== 'pending') throw httpError(409, 'This payment has already been reviewed.');
  if (decision === 'approved') {
    if (booking.status === 'cancelled' || transfer.amountPaise > Math.round(remainingAmount(booking) * 100)) {
      throw httpError(409, 'This transfer cannot be approved for the current booking.');
    }
    if (bookingPaymentMode(booking) !== 'demo') {
      if (await RetiredPaymentReference.exists({ _id: paymentReferenceDigest(transfer.reference) })) {
        throw httpError(409, 'This payment reference has already been verified for another booking.');
      }
      booking.payment.verifiedReferences = [...(booking.payment.verifiedReferences || []), transfer.reference];
    }
  }
  transfer.status = decision;
  transfer.reviewedAt = new Date();
  transfer.reviewedBy = req.admin.id;
  if (note && decision === 'rejected') transfer.reason = note;
  booking.payment.paidAmount = verifiedAmount(booking);
  booking.payment.remainingAmount = remainingAmount(booking);
  booking.payment.type = booking.payment.remainingAmount ? 'advance' : 'full';
  booking.payment.status = decision === 'approved' && booking.payment.remainingAmount > 0 ? 'partial' : decision;
  if (decision === 'approved') {
    if (bookingPaymentMode(booking) && ['pending', 'contacted'].includes(booking.status)) {
      booking.status = 'confirmed';
      booking.statusHistory.push({ status: 'confirmed', changedAt: transfer.reviewedAt, changedBy: req.admin.id });
    }
    transfer.receipt = {
      number: 'MYR-' + String(transfer._id).toUpperCase(),
      paidTotalPaise: Math.round(booking.payment.paidAmount * 100),
      balancePaise: Math.round(booking.payment.remainingAmount * 100),
      bookingStatus: booking.status,
    };
  }
  await saveBooking(booking);
  res.json({ success: true, data: adminBooking(booking) });
}

async function updateBookingStatus(req, res) {
  const { status } = req.body || {};
  const booking = await Booking.findOne({ bookingId: req.params.bookingId, ...Booking.activeFilter() });
  if (!booking) throw httpError(404, 'Booking not found.');
  if (!STATUS_TRANSITIONS[booking.status]?.includes(status)) throw httpError(409, 'This booking status change is unavailable.');
  if (booking.tourismStage && status !== 'completed') throw httpError(409, 'Use Tourism Management to review this standard booking.');
  if (booking.tourismStage && status === 'completed' && indiaDate.format(new Date(booking.travelDate)) > indiaDate.format(new Date())) {
    throw httpError(409, 'The trip cannot be completed before its travel date.');
  }
  if (status === 'confirmed' && bookingPaymentMode(booking) && verifiedAmount(booking) === 0) {
    throw httpError(409, 'Verify the advance payment before confirming this booking.');
  }
  if (status === 'cancelled' && booking.payment.transfers?.some((transfer) => transfer.status === 'pending')) {
    throw httpError(409, 'Review the pending payment first.');
  }
  if (status === 'cancelled' && (verifiedAmount(booking) > 0 || (!booking.payment.transfers && booking.payment.paidAmount > 0))) {
    throw httpError(409, 'Reconcile the payment before cancelling this booking.');
  }
  booking.status = status;
  booking.statusHistory.push({ status, changedAt: new Date(), changedBy: req.admin.id });
  await saveBooking(booking);
  res.json({ success: true, data: adminBooking(booking) });
}

async function getPaymentLink(req, res) {
  const booking = await Booking.findOne({ bookingId: req.params.bookingId, ...Booking.activeFilter() });
  if (!booking) throw httpError(404, 'Booking not found.');
  if (booking.status === 'cancelled' || !bookingPaymentMode(booking)) throw httpError(409, 'This booking has no payment link.');
  res.json({ access: booking.userId ? null : issueBookingAccess(booking), requiresLogin: Boolean(booking.userId) });
}

async function downloadReceipt(req, res) {
  const booking = await Booking.findOne({ bookingId: req.params.bookingId, ...Booking.activeFilter() });
  const transfer = booking?.payment.transfers?.id(req.params.transferId);
  if (!transfer || transfer.status !== 'approved') throw httpError(404, 'Verified payment receipt not found.');
  await streamReceipt(res, booking, transfer, bookingPaymentMode(booking) === 'demo');
}

async function downloadOwnReceipt(req, res) {
  const booking = await Booking.findOne({ bookingId: req.params.bookingId, userId: req.user.id, ...Booking.activeFilter() });
  const transfer = booking?.payment.transfers?.id(req.params.transferId);
  if (!transfer || transfer.status !== 'approved') throw httpError(404, 'Verified payment receipt not found.');
  await streamReceipt(res, booking, transfer, bookingPaymentMode(booking) === 'demo');
}

async function downloadOwnConfirmation(req, res) {
  const booking = await Booking.findOne({
    bookingId: req.params.bookingId, userId: req.user.id, ...Booking.activeFilter(),
  });
  if (!booking || !hasConfirmation(booking)) {
    throw httpError(404, 'Booking confirmation is available after payment verification.');
  }
  await streamConfirmation(res, booking, bookingPaymentMode(booking) === 'demo');
}

function tripText(value, maximum) {
  if (typeof value !== 'string' || value.trim().length > maximum) throw httpError(400, 'A trip detail is too long or invalid.');
  return value.trim();
}

function tripPhoto(value) {
  const source = tripText(value, 500);
  if (!source) return '';
  let url;
  try {
    url = new URL(source);
  } catch {
    throw httpError(400, 'Enter a valid HTTPS image URL.');
  }
  if (url.protocol !== 'https:' || url.username || url.password) throw httpError(400, 'Enter a valid HTTPS image URL.');
  return source;
}

async function updateTripPlan(req, res) {
  const input = req.body;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw httpError(400, 'Enter valid trip details.');
  const booking = await Booking.findOne({ bookingId: req.params.bookingId, ...Booking.activeFilter() });
  if (!booking) throw httpError(404, 'Booking not found.');
  for (const [field, maximum] of Object.entries(TRIP_FIELDS)) {
    if (!Object.hasOwn(input, field)) continue;
    const value = field.endsWith('PhotoUrl') ? tripPhoto(input[field]) : tripText(input[field], maximum);
    booking.set('trip.' + field, value || undefined);
  }
  if (Object.hasOwn(input, 'sightseeing')) {
    if (!Array.isArray(input.sightseeing) || input.sightseeing.length > 4) throw httpError(400, 'Add up to four sightseeing stops.');
    const stops = input.sightseeing.map((stop) => {
      if (!stop || typeof stop !== 'object' || Array.isArray(stop)) throw httpError(400, 'Enter a valid sightseeing stop.');
      const name = tripText(stop.name, 180);
      if (!name) throw httpError(400, 'Enter a name for every sightseeing stop.');
      return { name, note: tripText(stop.note ?? '', 300), photoUrl: tripPhoto(stop.photoUrl ?? '') };
    });
    booking.set('trip.sightseeing', stops);
  }
  await saveBooking(booking);
  res.json({ success: true, data: adminBooking(booking) });
}

async function readSettings(req, res) {
  res.json({ data: await getPaymentSettings() });
}

async function saveSettings(req, res) {
  res.json({ data: await updatePaymentSettings(req.body, req.admin.id) });
}

module.exports = {
  getBookingConfig, createBooking, getAllBookings, getBookingStats, getCustomers, getMyBookings, getBookingById,
  getDeletedBookings, trashBooking, restoreBooking,
  submitTransfer, getPaymentSummary, reviewTransfer, updateBookingStatus,
  getPaymentLink, downloadReceipt, downloadOwnReceipt, downloadOwnConfirmation, readSettings, saveSettings, updateTripPlan,
  deleteOwnBooking, cancelOwnRequest, cancelOwnTourRequest, requestOwnCancellation,
};
