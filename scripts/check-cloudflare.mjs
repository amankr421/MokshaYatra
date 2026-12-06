import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const origin = 'https://localhost';
const base = process.env.MOKSHAYATRA_FIXTURE_URL || 'http://127.0.0.1:4481';
assert.equal(new URL(base).hostname, '127.0.0.1', 'Use this fixture only with a loopback Worker.');
const email = `${randomUUID()}@example.test`;
const password = 'D1-fixture-only-password';
let token;
let cookie;
let trustedCookie;
let issuedCookies;

async function request(method, path, expected, data, auth) {
  const headers = { Origin: origin, 'User-Agent': 'D1 fixture trusted browser/1.0' };
  if (data) headers['Content-Type'] = 'application/json';
  if (auth === 'user') headers.Authorization = `Bearer ${token}`;
  if (auth === 'admin') headers.Cookie = cookie;
  if (auth === 'trusted') headers.Cookie = trustedCookie;
  const res = await fetch(base + path, { method, headers, body: data && JSON.stringify(data) });
  if (res.status !== expected) throw new Error(`${method} ${path}: expected ${expected}, got ${res.status} ${await res.text()}`);
  if (expected === 204) return null;
  if (res.headers.get('content-type')?.includes('application/pdf')) return Buffer.from(await res.arrayBuffer());
  if (path === '/api/admin/login' && expected === 200) {
    issuedCookies = res.headers.getSetCookie();
    cookie = issuedCookies.find((value) => value.startsWith('mokshayatra_admin_session='))?.split(';')[0];
    trustedCookie = issuedCookies.find((value) => value.startsWith('mokshayatra_trusted_device='))?.split(';')[0] || trustedCookie;
  }
  return res.json();
}

function code(offset = 0) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const hash = createHmac('sha1', '12345678901234567890').update(counter).digest();
  return String((hash.readUInt32BE(hash.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}

await request('GET', '/ready', 200);
assert.deepEqual(await request('GET', '/api/site-content', 200), { data: [] });
await request('POST', '/api/auth/register', 201, { firstName: 'Fixture', lastName: 'Traveller', email, phone: '9999999999', password });
await request('POST', '/api/auth/register', 409, { firstName: 'Fixture', lastName: 'Traveller', email, phone: '9999999999', password });
({ token } = await request('POST', '/api/auth/login', 200, { email, password }));
assert.equal((await request('GET', '/api/auth/me', 200, null, 'user')).user.email, email);
await request('GET', '/api/admin/me', 401);
const firstCode = code(-1);
await request('POST', '/api/admin/login', 200, { email: 'operator@example.test', password, code: firstCode, trustDevice: true });
assert.ok(cookie);
assert.ok(trustedCookie);
assert.ok(issuedCookies.every((entry) => /HttpOnly/i.test(entry) && /Secure/i.test(entry) && /SameSite=Strict/i.test(entry)),
  issuedCookies.map((entry) => entry.split(';').slice(1).join(';')).join('\n'));
await request('GET', '/api/admin/me', 200, null, 'admin');
await request('POST', '/api/admin/login', 401, { email: 'operator@example.test', password, code: firstCode });
await request('POST', '/api/admin/logout', 204, null, 'admin');
await request('GET', '/api/admin/me', 401, null, 'admin');
await request('POST', '/api/admin/login', 200, { email: 'operator@example.test', password, rememberMe: true }, 'trusted');
assert.equal(issuedCookies.length, 1);

await request('PUT', '/api/bookings/payment-settings', 403, { mode: 'demo' }, 'admin');
await request('PUT', '/api/bookings/payment-settings', 200, { mode: 'demo', auth: { password, code: code() } }, 'admin');
const details = { requestKey: randomUUID(), packageType: 'Gold', peopleCount: 1,
  travelDate: new Date(Date.now() + 604800000).toISOString().slice(0, 10), payByTransfer: true };
await request('POST', '/api/bookings', 401, details);
const booking = await request('POST', '/api/bookings', 201, details, 'user');
assert.equal(booking.data.status, 'pending');
assert.match(booking.payment.qr, /^data:image\/svg\+xml;base64,/);
const id = booking.data.bookingId;
const bookingPath = `/api/bookings/${id}`;
assert.equal((await request('POST', '/api/bookings', 200, details, 'user')).data.bookingId, id);
await request('POST', `${bookingPath}/transfers`, 201, { reference: 'DEMOBANK123', amountPaise: 10000, method: 'bank' }, 'user');
const row = (await request('GET', `/api/bookings/all?search=${id}`, 200, null, 'admin')).data[0];
const trans = row.payment.transfers[0]._id;
const reviewPath = `${bookingPath}/transfers/${trans}`;
const reviewed = await request('PATCH', reviewPath, 200, { decision: 'approved' }, 'admin');
assert.equal(reviewed.data.status, 'confirmed');
assert.equal(reviewed.data.payment.paidAmount, 100);
const travellerBooking = (await request('GET', bookingPath, 200, null, 'user')).data;
assert.equal(travellerBooking.payment.paidAmount, 100);
assert.equal(travellerBooking.payment.remainingAmount, travellerBooking.package.price - 100);
const receipt = await request('GET', `${reviewPath}/receipt`, 200, null, 'admin');
assert.equal(receipt.subarray(0, 5).toString(), '%PDF-');
assert.ok(receipt.includes(Buffer.from(`https://mokshayatra.pages.dev/dashboard/bookings/${id}`)));
assert.ok(receipt.includes(Buffer.from('/Subtype /Link')));
assert.ok(receipt.includes(Buffer.from('/Subtype /Image')));
assert.equal((await request('GET', `${bookingPath}/my-receipts/${trans}`, 200, null, 'user')).subarray(0, 5).toString(), '%PDF-');
const customers = await request('GET', `/api/bookings/customers?search=${email}`, 200, null, 'admin');
assert.equal(customers.data[0].bookings, 1);
const totals = await request('GET', '/api/bookings/stats', 200, null, 'admin');
assert.equal(totals.data.totalRevenue, 0);
assert.equal(totals.data.outstandingBalance, 0);
assert.equal(totals.data.demoRevenue, 100);
assert.equal(totals.data.demoOutstandingBalance, travellerBooking.payment.remainingAmount);

await request('PUT', `${bookingPath}/trip`, 200, { hotelName: 'Fixture Hotel', sightseeing: [{ name: 'Bodh Gaya' }] }, 'admin');
assert.equal((await request('GET', bookingPath, 200, null, 'user')).data.trip.hotelName, 'Fixture Hotel');
await request('POST', '/api/reviews', 201, { bookingId: id, rating: 5, message: 'Fixture review.' }, 'user');
const pending = await request('GET', '/api/reviews/moderation', 200, null, 'admin');
await request('PATCH', `/api/reviews/moderation/${pending.data[0]._id}`, 204, { status: 'published' }, 'admin');
assert.equal((await request('GET', '/api/reviews', 200)).data[0].message, 'Fixture review.');
await request('PUT', '/api/site-content/hero-video', 204, { video: 'https://example.test/gaya.mp4' }, 'admin');
assert.equal((await request('GET', '/api/site-content', 200)).data[0].video, 'https://example.test/gaya.mp4');
await request('PUT', '/api/site-content/hero-video', 204, { video: '' }, 'admin');
await request('POST', '/api/enquiries', 401, { message: 'Guest enquiry.' });
const enquiry = (await request('POST', '/api/enquiries', 201, {
  message: 'When is my pickup?', email: 'spoofed@example.test',
}, 'user')).data;
const ownerToken = token;
const secondEmail = `${randomUUID()}@example.test`;
await request('POST', '/api/auth/register', 201, { firstName: 'Other', lastName: 'Traveller', email: secondEmail, phone: '9999999999', password });
({ token } = await request('POST', '/api/auth/login', 200, { email: secondEmail, password }));
const secondToken = token;
assert.equal((await request('GET', '/api/enquiries/mine', 200, null, 'user')).total, 0);
await request('POST', `/api/enquiries/mine/${enquiry._id}/replies`, 404, { message: 'Other customer.' }, 'user');
const otherEnquiry = (await request('POST', '/api/enquiries', 201, { message: 'What packages are available?' }, 'user')).data;
token = ownerToken;
const enquiries = (await request('GET', '/api/enquiries?open=true', 200, null, 'admin')).data;
assert.deepEqual(enquiries.map(({ category }) => category), ['booked', 'account']);
assert.equal(enquiries[0].email, email);
assert.equal((await request('GET', '/api/enquiries?category=account', 200, null, 'admin')).data[0]._id, otherEnquiry._id);
await request('POST', `/api/enquiries/${enquiry._id}/replies`, 401, { message: 'Fake admin.' }, 'user');
await request('POST', `/api/enquiries/${enquiry._id}/replies`, 201, { message: 'Your coordinator will confirm pickup.' }, 'admin');
await request('PATCH', `/api/enquiries/${enquiry._id}/resolve`, 409, { replyCount: 0 }, 'admin');
await request('PATCH', `/api/enquiries/${enquiry._id}/resolve`, 204, { replyCount: 1 }, 'admin');
const own = (await request('GET', '/api/enquiries/mine', 200, null, 'user')).data;
assert.equal(own.length, 1);
assert.equal(own[0].replies[0].message, 'Your coordinator will confirm pickup.');
assert.ok(own[0].resolvedAt);
const followUp = await request('POST', `/api/enquiries/mine/${enquiry._id}/replies`, 201, { message: 'Will they meet us at Gaya Junction?' }, 'user');
assert.equal(followUp.data.resolvedAt, undefined);
assert.deepEqual(followUp.data.replies.map(({ author }) => author), ['admin', 'customer']);
assert.equal((await request('GET', '/api/enquiries?open=true&category=booked', 200, null, 'admin')).total, 1);

const tourCatalog = await request('GET', '/api/tourism/catalog', 200);
assert.deepEqual(tourCatalog.packages.map(({ title }) => title), ['Gaya Ji Darshan', 'Bodh Gaya Explorer', 'Complete Gaya Experience']);
assert.ok(tourCatalog.packages.every(({ pricePaise }) => pricePaise === null));
assert.equal(tourCatalog.customTour.title, 'Customize Your Trip');
assert.ok(tourCatalog.destinations.length >= 12);
await request('GET', '/api/tourism/admin/catalog', 401);
const adminCatalog = await request('GET', '/api/tourism/admin/catalog', 200, null, 'admin');
assert.equal(adminCatalog.packages.find(({ id }) => id === 'buddhist-spiritual-journey').archived, true);
assert.equal(adminCatalog.packages.find(({ id }) => id === 'gaya-ji-darshan').pricePaise, 249900);
const metta = adminCatalog.destinations.find(({ id }) => id === 'metta-buddharam-temple');
const destinationEditor = '/api/tourism/admin/catalog/destinations/' + metta.id;
const smallPhoto = readFileSync(new URL('../client/public/assets/tourism/great-buddha-statue-1-small.webp', import.meta.url));
await request('POST', '/api/tourism/admin/photos', 401, { webp: smallPhoto.toString('base64') });
await request('POST', '/api/tourism/admin/photos', 400, { webp: 'bm90IGFuIGltYWdl' }, 'admin');
const { src: uploadedSrc } = await request('POST', '/api/tourism/admin/photos', 201, { webp: smallPhoto.toString('base64') }, 'admin');
const uploaded = await fetch(base + uploadedSrc);
assert.match(uploaded.headers.get('content-type'), /image\/webp/);
assert.deepEqual(Buffer.from(await uploaded.arrayBuffer()), smallPhoto);
assert.ok(!(await request('GET', '/api/site-content', 200)).data.some(({ kind }) => kind === 'tourism-photo'));
await request('PUT', destinationEditor, 400, { ...metta, photos: [{ src: uploadedSrc }] }, 'admin');
const licensed = metta.photos[0];
const { data: withoutCredits } = await request('PUT', destinationEditor, 200, { ...metta, photos: [
  { src: licensed.src, caption: licensed.caption }, { src: uploadedSrc, caption: 'Original fixture photo' },
] }, 'admin');
assert.equal(withoutCredits.photos[0].license, licensed.license);
assert.equal(withoutCredits.photos[0].author, licensed.author);
assert.equal(withoutCredits.photos[1].author, '');
assert.doesNotMatch(await fetch(base + '/licenses').then((res) => res.text()), /Original fixture photo/);
const hotel = { name: 'Fixture Inn', address: 'Fixture address', photo: { src: uploadedSrc, caption: 'Fixture hotel photo', author: 'Fixture credit', source: 'https://example.test/photo' } };
await request('PUT', destinationEditor, 200, { ...metta, hotels: [hotel] }, 'admin');
assert.match(await fetch(base + '/licenses').then((res) => res.text()), /Fixture credit/);
await request('PUT', destinationEditor, 200, { ...metta, hotels: [{ ...hotel, photo: null }] }, 'admin');
assert.doesNotMatch(await fetch(base + '/licenses').then((res) => res.text()), /Fixture credit/);
await request('PUT', destinationEditor, 400, { ...metta, photos: [{ ...metta.photos[0], src: 'javascript:void(0)' }] }, 'admin');
await request('PUT', destinationEditor, 200, { ...metta, published: false }, 'admin');
assert.equal((await request('GET', '/api/tourism/catalog', 200)).destinations.some(({ id }) => id === metta.id), false);
await request('PUT', destinationEditor, 200, metta, 'admin');
assert.equal((await request('GET', '/api/tourism/catalog', 200)).destinations.some(({ id }) => id === metta.id), true);
const explorer = adminCatalog.packages.find(({ id }) => id === 'bodh-gaya-explorer');
const packageEditor = '/api/tourism/admin/catalog/packages/' + explorer.id;
await request('PUT', packageEditor, 200, { ...explorer, pricePaise: 124500, priceApproved: true }, 'admin');
assert.equal((await request('GET', '/api/tourism/catalog', 200)).packages.find(({ id }) => id === explorer.id).pricePaise, 124500);
await request('PUT', packageEditor, 200, { ...explorer, pricePaise: 124500, enabled: false }, 'admin');
assert.equal((await request('GET', '/api/tourism/catalog', 200)).packages.some(({ id }) => id === explorer.id), false);
assert.equal((await request('GET', '/api/tourism/admin/catalog', 200, null, 'admin')).packages.find(({ id }) => id === explorer.id).pricePaise, 124500);
await request('PUT', packageEditor, 200, explorer, 'admin');
await request('POST', '/api/tourism/enquiries', 401, {});
const { reference: tourRef } = await request('POST', '/api/tourism/enquiries', 201, {
  packageId: 'gaya-ji-darshan', date: details.travelDate, adults: 2, children: 1, duration: 1,
  pickup: 'Gaya Junction', drop: 'Hotel', transport: 'Sedan', accommodation: 'No hotel required', guide: 'Requested',
}, 'user');
const tour = '/api/tourism/admin/enquiries/' + tourRef;
const inbox = await request('GET', '/api/tourism/admin/enquiries?search=&stage=&page=1', 200, null, 'admin');
assert.ok(inbox.data.some(({ reference }) => reference === tourRef));
await request('PATCH', tour + '/stage', 204, { stage: 'under_review' }, 'admin');
await request('PUT', tour + '/quotation', 400, {}, 'admin');
await request('PUT', tour + '/quotation', 204, {
  items: [{ label: 'Transport', amountPaise: 250000 }, { label: 'Guide', amountPaise: 150000 }],
  journey: 'Gaya Junction pickup and Gaya Ji circuit.', terms: 'Fixture terms.', validUntil: details.travelDate, servicesConfirmed: true,
}, 'admin');
const ownTour = (await request('GET', '/api/tourism/enquiries/mine', 200, null, 'user')).data[0];
assert.equal(ownTour.reference, tourRef);
assert.equal(ownTour.quote.totalPaise, 400000);
const decisionPath = `/api/tourism/enquiries/${tourRef}/decision`;
token = secondToken;
assert.equal((await request('GET', '/api/tourism/enquiries/mine', 200, null, 'user')).total, 0);
await request('POST', decisionPath, 409, { decision: 'accepted', revision: ownTour.quote.revision }, 'user');
await request('PUT', tour + '/quotation', 401, {}, 'user');
token = ownerToken;
await request('POST', decisionPath, 409, { decision: 'accepted', revision: 'old quote' }, 'user');
await request('POST', decisionPath, 204, {
  decision: 'accepted', revision: ownTour.quote.revision,
}, 'user');
await request('POST', tour + '/convert', 409, null, 'admin');

await request('DELETE', bookingPath, 204, null, 'admin');
await request('GET', bookingPath, 404, null, 'user');
assert.equal((await request('GET', '/api/bookings/trash', 200, null, 'admin')).data[0].bookingId, id);
await request('PATCH', `${bookingPath}/restore`, 204, null, 'admin');
assert.equal((await request('GET', bookingPath, 200, null, 'user')).data.bookingId, id);

await request('PUT', '/api/bookings/payment-settings', 200, { mode: 'live', upiId: 'fixture@test', auth: { password, code: code(1) } }, 'admin');
const reference = 'TEST' + randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
const transfers = [];
for (let i = 0; i < 2; i++) {
  const draft = await request('POST', '/api/bookings', 201, { ...details, requestKey: randomUUID() }, 'user');
  const path = `/api/bookings/${draft.data.bookingId}`;
  await request('POST', `${path}/transfers`, 201, { reference, amountPaise: 50000 }, 'user');
  const { data } = await request('GET', `/api/bookings/all?search=${draft.data.bookingId}`, 200, null, 'admin');
  transfers.push(`${path}/transfers/${data[0].payment.transfers[0]._id}`);
}
const approvals = await Promise.all(transfers.map(async (path) => {
  const response = await fetch(base + path, { method: 'PATCH', headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' }, body: '{"decision":"approved"}' });
  return response.status;
}));
assert.deepEqual(approvals.sort(), [200, 409]);
const mixedTotals = (await request('GET', '/api/bookings/stats', 200, null, 'admin')).data;
assert.equal(mixedTotals.totalRevenue, 500);
assert.equal(mixedTotals.demoRevenue, 100);
assert.equal(mixedTotals.outstandingBalance, travellerBooking.package.price - 500);
assert.equal(mixedTotals.demoOutstandingBalance, travellerBooking.payment.remainingAmount);
const { bookingId: tourBooking } = await request('POST', tour + '/convert', 201, null, 'admin');
assert.equal((await request('POST', tour + '/convert', 200, null, 'admin')).bookingId, tourBooking);
const tourPayment = '/api/bookings/' + tourBooking;
await request('POST', tourPayment + '/transfers', 201, { reference: 'TOUR' + randomUUID().replaceAll('-', '').slice(0, 12), amountPaise: 10000 }, 'user');
const tourRow = (await request('GET', '/api/bookings/all?service=tourism', 200, null, 'admin')).data[0];
assert.equal(tourRow.bookingId, tourBooking);
assert.equal((await request('GET', '/api/tourism/enquiries/mine', 200, null, 'user')).data[0].status, 'payment_verification');
const tourTransfer = tourPayment + '/transfers/' + tourRow.payment.transfers[0]._id;
await request('PATCH', tourTransfer, 200, { decision: 'approved' }, 'admin');
assert.equal((await request('GET', '/api/tourism/enquiries/mine', 200, null, 'user')).data[0].status, 'confirmed');
assert.equal((await request('GET', tourTransfer + '/receipt', 200, null, 'admin')).subarray(0, 5).toString(), '%PDF-');
assert.equal((await request('GET', '/api/bookings/stats', 200, null, 'admin')).data.totalRevenue, mixedTotals.totalRevenue);
assert.ok(!(await request('GET', '/api/bookings/mine', 200, null, 'user')).data.some((item) => item.bookingId === tourBooking));
await request('POST', '/api/admin/logout', 204, null, 'admin');
await request('GET', '/api/admin/me', 401, null, 'admin');
console.log('D1 workflows passed: signup, TOTP, pilgrimage bookings, tourism enquiry and quote, customer isolation, Demo protection, UTR, receipts, reviews, site content, enquiries and trash/restore.');
