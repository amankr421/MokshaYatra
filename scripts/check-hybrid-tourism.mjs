import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const base = process.env.MOKSHAYATRA_FIXTURE_URL || 'http://127.0.0.1:4494';
assert.equal(new URL(base).hostname, '127.0.0.1', 'Use only the disposable local Worker.');
const password = 'D1-fixture-only-password';
let cookie, token, other;
const day = (offset) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() + offset * 86400000);
function totp(offset) {
  const data = Buffer.alloc(8); data.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const digest = createHmac('sha1', '12345678901234567890').update(data).digest();
  return String((digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}
async function req(method, path, status, body, auth) {
  const response = await fetch(base + path, { method, headers: { Origin: base,
    ...(body && { 'Content-Type': 'application/json' }), ...(auth === 'admin' && { cookie }),
    ...(auth === 'user' && { Authorization: 'Bearer ' + token }), ...(auth === 'other' && { Authorization: 'Bearer ' + other }),
  }, ...(body && { body: JSON.stringify(body) }) });
  assert.ok([status].flat().includes(response.status), method + ' ' + path + ' HTTP ' + response.status + ' ' + (await response.clone().text()).slice(0, 280));
  if (path === '/api/admin/login') cookie = response.headers.getSetCookie().find((item) => item.startsWith('mokshayatra_admin_session='))?.split(';')[0];
  if (response.status === 204) return;
  if (response.headers.get('Content-Type')?.includes('application/pdf')) return Buffer.from(await response.arrayBuffer());
  return response.json();
}
async function loginCustomer() {
  const email = 'hybrid-' + randomUUID().slice(0, 8) + '@example.test';
  await req('POST', '/api/auth/register', 201, { firstName: 'Aarav', lastName: 'Sharma', phone: '9876543210', email, password });
  return (await req('POST', '/api/auth/login', 200, { email, password })).token;
}
await req('POST', '/api/admin/login', 200, { email: 'operator@example.test', password, code: totp(-1) });
await req('PUT', '/api/bookings/payment-settings', 200, { mode: 'demo', auth: { password, code: totp(0) } }, 'admin');
token = await loginCustomer();
other = await loginCustomer();
const root = '/api/tourism';
const id = 'gaya-ji-darshan';
const pricing = (await req('GET', root + '/admin/pricing', 200, null, 'admin')).packages.find((item) => item.id === id);
const setup = { enabled: true, maxPeople: 6, vehicleCapacity: 4, leadDays: 1, terms: 'Test terms · availability approval before payment.',
  addons: [{ id: 'local-guide', kind: 'guide', unit: 'day', label: 'Local guide', amountPaise: 31000, enabled: true },
    { id: 'local-hotel', kind: 'hotel', unit: 'room-night', label: 'Standard hotel', capacity: 2, amountPaise: 89000, enabled: true }] };
await req('PUT', root + '/admin/pricing/' + id, 401, setup, 'user');
await req('PUT', root + '/admin/pricing/' + id, 400, { ...setup, addons: [{ ...setup.addons[0], amountPaise: null }] }, 'admin');
const basePrice = root + '/admin/pricing/' + id + '/package';
await req('PATCH', basePrice, 401, { pricePaise: 251500, priceApproved: true, inclusions: pricing.inclusions }, 'user');
await req('PATCH', basePrice, 200, { pricePaise: 251500, priceApproved: true, inclusions: pricing.inclusions }, 'admin');
await req('PUT', root + '/admin/pricing/' + id, 200, setup, 'admin');
const options = (await req('GET', root + '/standard/options', 200)).packages;
assert.equal(options.length, 3);
assert.equal(options.find((item) => item.id === id).pricePaise, 251500);
const fields = { packageId: id, date: day(7), adults: 2, children: 1, name: 'Aarav Sharma', phone: '9876543210',
  pickup: 'Gaya Junction', drop: 'Hotel', services: [{ id: 'local-guide' }, { id: 'local-hotel', rooms: 2, nights: 1 }] };
await req('POST', root + '/standard/estimate', 400, { ...fields, date: day(0) }, 'user');
await req('POST', root + '/standard/estimate', 400, { ...fields, adults: 6 }, 'user');
await req('POST', root + '/standard/estimate', 400, { ...fields, services: [{ id: 'local-hotel', rooms: 1, nights: 1 }] }, 'user');
await req('POST', root + '/standard/estimate', 400, { ...fields, adults: 5, children: 0, services: [] }, 'user');
await req('POST', root + '/standard/estimate', 400, { ...fields, pickup: 'Gaya International Airport' }, 'user');
await req('POST', root + '/standard/estimate', 400, { ...fields, phone: 'invalid' }, 'user');
const cost = await req('POST', root + '/standard/estimate', 200, fields, 'user');
assert.equal(cost.totalPaise, 460500);
const request = { ...fields, requestKey: randomUUID(), acceptTerms: true, priceKey: cost.priceKey, totalPaise: 1 };
await req('POST', root + '/standard/bookings', 409, { ...request, priceKey: 'wrong' }, 'user');
const answers = await Promise.all([req('POST', root + '/standard/bookings', [200, 201], request, 'user'), req('POST', root + '/standard/bookings', [200, 201], request, 'user')]);
const { bookingId } = answers[0];
assert.equal(answers[1].bookingId, bookingId);
const bookingPath = '/api/bookings/' + bookingId;
const availability = root + '/admin/bookings/' + bookingId + '/availability';
await req('GET', bookingPath, 404, null, 'other');
await req('PATCH', availability, 401, { action: 'available' }, 'user');
assert.equal((await req('GET', bookingPath + '/payment', 200, null, 'user')).payment, null);
const transfer = { reference: 'DEMO' + randomUUID().replaceAll('-', '').slice(0, 18), amountPaise: cost.totalPaise, method: 'bank' };
await req('POST', bookingPath + '/transfers', 409, transfer, 'user');
await req('PATCH', availability, 409, { action: 'payment_requested' }, 'admin');
await req('PATCH', availability, 204, { action: 'available' }, 'admin');
assert.equal((await req('GET', bookingPath + '/payment', 200, null, 'user')).payment, null);
await req('PATCH', availability, 204, { action: 'payment_requested' }, 'admin');
await req('PATCH', availability, 204, { action: 'payment_requested' }, 'admin');
const payment = await req('GET', bookingPath + '/payment', 200, null, 'user');
assert.equal(payment.payment.demo, true, 'Standard payment test requires demo-only checkout.');
await req('POST', bookingPath + '/transfers', 400, { ...transfer, amountPaise: 100 }, 'user');
await req('POST', bookingPath + '/transfers', 201, transfer, 'user');
await req('POST', bookingPath + '/transfers', 200, transfer, 'user');
const pending = (await req('GET', bookingPath, 200, null, 'user')).data;
const paymentId = pending.payment.transfers[0].id;
await req('PATCH', bookingPath + '/transfers/' + paymentId, 200, { decision: 'approved' }, 'admin');
const result = (await req('GET', bookingPath, 200, null, 'user')).data;
assert.equal(result.status, 'confirmed');
assert.equal(result.payment.remainingAmount, 0);
assert.equal((await req('GET', bookingPath + '/my-receipts/' + paymentId, 200, null, 'user')).subarray(0, 5).toString(), '%PDF-');
await req('PATCH', basePrice, 200, { pricePaise: 255000, priceApproved: true, inclusions: pricing.inclusions }, 'admin');
assert.equal((await req('GET', bookingPath, 200, null, 'user')).data.tourismPricing.totalPaise, cost.totalPaise);
await req('PATCH', root + '/standard/bookings/' + bookingId + '/cancel', 409, {}, 'user');
const nextPrice = await req('POST', root + '/standard/estimate', 200, fields, 'user');
const alternate = await req('POST', root + '/standard/bookings', 201, { ...request, priceKey: nextPrice.priceKey, requestKey: randomUUID() }, 'user');
await req('PATCH', root + '/standard/bookings/' + alternate.bookingId + '/cancel', 404, {}, 'other');
await req('PATCH', root + '/standard/bookings/' + alternate.bookingId + '/cancel', 204, {}, 'user');
const declined = await req('POST', root + '/standard/bookings', 201, { ...request, priceKey: nextPrice.priceKey, requestKey: randomUUID() }, 'user');
await req('PATCH', root + '/admin/bookings/' + declined.bookingId + '/availability', 204, { action: 'rejected' }, 'admin');
assert.equal((await req('GET', '/api/notifications', 200, null, 'user')).items.filter((notice) => notice.kind === 'tour_payment_requested').length, 1);
const noticeKinds = (await req('GET', '/api/notifications', 200, null, 'user')).items.map((notice) => notice.kind);
for (const kind of ['tour_booking_approved', 'tour_booking_rejected', 'payment_submitted', 'payment_verified', 'booking_confirmed', 'receipt_available', 'booking_cancelled']) assert.ok(noticeKinds.includes(kind), kind);
assert.equal((await req('GET', root + '/standard/bookings/mine', 200, null, 'other')).total, 0);

const standardToken = token;
token = await loginCustomer();
const custom = { requestKey: randomUUID(), packageId: id, date: day(10), adults: 2, children: 0, duration: 1,
  pickup: 'Gaya Junction', drop: 'Hotel', transport: 'Sedan', accommodation: 'No hotel required', guide: 'Requested' };
const { reference } = await req('POST', root + '/enquiries', 201, custom, 'user');
assert.equal((await req('POST', root + '/enquiries', 200, custom, 'user')).reference, reference);
const adminEnquiry = root + '/admin/enquiries/' + reference;
const draft = await req('GET', adminEnquiry + '/draft', 200, null, 'admin');
assert.equal(draft.items.length, 2);
const quote = { ...draft, servicesConfirmed: true, validUntil: day(3), previousRevision: null, requestKey: randomUUID(), inclusions: 'Guide', exclusions: 'Personal expenses' };
await req('PUT', adminEnquiry + '/quotation', 204, quote, 'admin');
await req('PUT', adminEnquiry + '/quotation', 204, quote, 'admin');
const entry = () => req('GET', root + '/enquiries/mine?tour=' + reference, 200, null, 'user').then((output) => output.data[0]);
const original = (await entry()).quote;
await req('PUT', adminEnquiry + '/quotation', 204, { ...quote, requestKey: randomUUID(), previousRevision: original.revision, terms: 'Updated test terms' }, 'admin');
const revised = (await entry()).quote;
assert.notEqual(revised.revision, original.revision);
const decision = root + '/enquiries/' + reference + '/decision';
await req('POST', decision, 409, { decision: 'accepted', revision: original.revision }, 'user');
await req('POST', decision, 409, { decision: 'accepted', revision: revised.revision }, 'other');
await req('POST', decision, 204, { decision: 'accepted', revision: revised.revision }, 'user');
await req('POST', decision, 204, { decision: 'accepted', revision: revised.revision }, 'user');
assert.equal((await req('GET', '/api/notifications', 200, null, 'user')).items.filter((notice) => notice.kind === 'tour_quote_accepted').length, 1);
await req('POST', adminEnquiry + '/convert', 409, {}, 'admin');
await req('PUT', '/api/bookings/payment-settings', 200, { mode: 'live', upiId: 'tour-fixture@bank', auth: { password, code: totp(1) } }, 'admin');
const converted = await req('POST', adminEnquiry + '/convert', 201, {}, 'admin');
assert.equal((await req('POST', adminEnquiry + '/convert', 200, {}, 'admin')).bookingId, converted.bookingId);
const customBooking = '/api/bookings/' + converted.bookingId;
const customTransfer = { reference: 'TEST' + randomUUID().replaceAll('-', '').slice(0, 16), amountPaise: revised.totalPaise, method: 'upi' };
await req('GET', customBooking + '/payment', 200, null, 'user');
await req('POST', customBooking + '/transfers', 201, customTransfer, 'user');
const customPending = (await req('GET', customBooking, 200, null, 'user')).data;
const customPaymentId = customPending.payment.transfers[0].id;
await req('PATCH', customBooking + '/transfers/' + customPaymentId, 200, { decision: 'approved' }, 'admin');
assert.equal((await req('GET', customBooking, 200, null, 'user')).data.status, 'confirmed');
assert.equal((await req('GET', customBooking + '/my-receipts/' + customPaymentId, 200, null, 'user')).subarray(0, 5).toString(), '%PDF-');
assert.equal((await req('GET', root + '/admin/overview', 200, null, 'admin')).confirmed > 0, true);
if (process.env.HYBRID_BROWSER_FIXTURE === '1') writeFileSync('tmp/hybrid-browser-fixture.json', JSON.stringify({ token: standardToken, cookie, bookingId }));
console.log('Hybrid Worker smoke passed: catalog, configured prices, validation, approval and payment gates, retries, standard and quotation receipts, notifications, account isolation and quote revisions.');
