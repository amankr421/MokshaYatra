import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const base = 'http://127.0.0.1:' + (process.env.TOURISM_CHECKOUT_TEST_PORT || '4498')
const api = '/api/tourism'
const password = 'D1-fixture-only-password'
const offsetDays = Number(process.env.TOURISM_CHECKOUT_TEST_OFFSET || 0)
const day = (offset) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() + (offset + offsetDays) * 86400000)
const fixture = (process.env.TOURISM_CHECKOUT_TEST_STORAGE || 'tmp/tourism-direct') + '/v3/d1/miniflare-D1DatabaseObject'
function useFixture(operation) {
  const db = new DatabaseSync(join(fixture, readdirSync(fixture).find((name) => /^[0-9a-f]{64}\.sqlite$/.test(name))))
  try { db.exec('PRAGMA busy_timeout=5000'); return operation(db) }
  finally { db.close() }
}
let cookie
async function send(method, path, expected, body, auth) {
  const res = await fetch(base + path, { method, signal: AbortSignal.timeout(10000), headers: {
    Origin: base, ...(body && { 'content-type': 'application/json' }),
    ...(auth === 'admin' ? { cookie } : auth ? { authorization: 'Bearer ' + auth } : {}),
  }, ...(body && { body: JSON.stringify(body) }) })
  assert.ok([expected].flat().includes(res.status), method + ' ' + path + ' ' + res.status + ' ' + (await res.clone().text()).slice(0, 250))
  if (path === '/api/admin/login') cookie = res.headers.getSetCookie().find((value) => value.startsWith('mokshayatra_admin_session=')).split(';')[0]
  if (res.status === 204) return { status: 204 }
  return res.headers.get('content-type')?.includes('application/pdf') ? Buffer.from(await res.arrayBuffer()) : { status: res.status, ...await res.json() }
}
async function register() {
  const email = 'checkout-review-' + randomUUID().slice(0, 8) + '@example.test'
  await send('POST', '/api/auth/register', 201, { firstName: 'Sample', lastName: 'Traveller', phone: '9876543210', email, password })
  return (await send('POST', '/api/auth/login', 200, { email, password })).token
}
const counter = Buffer.alloc(8)
useFixture((db) => db.exec('DELETE FROM request_limits'))
counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
const hmac = createHmac('sha1', '12345678901234567890').update(counter).digest()
const code = String((hmac.readUInt32BE(hmac.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0')
await send('POST', '/api/admin/login', 200, { email: 'operator@example.test', password, code })
useFixture((db) => db.prepare("DELETE FROM site_content WHERE id='tourism-checkout'").run())
const defaults = await send('GET', api + '/checkout/options', 200)
assert.deepEqual(Object.values(defaults.custom).map((route) => route.basePaise), [249900, 299900, 599900])
assert.ok(Object.values(defaults.custom).every((route) => route.enabled && route.allowedStops.length > 0))
await send('PUT', api + '/admin/checkout', 200, { advanceEnabled: true, percentage: 25, minimumPaise: 0, balanceDays: 1 }, 'admin')
const first = await register()
const second = await register()
const date = day(10)
const customDate = day(12)
const thirdDate = day(14)
const fields = { checkout: true, date, packageId: 'gaya-ji-darshan', adults: 2, children: 0, luggage: 1,
  name: 'Sample Traveller', phone: '9876543210', pickup: 'Gaya Junction', drop: 'Hotel', services: [] }

const estimate = (body, user, status = 200) => send('POST', api + '/standard/estimate', status, body, user)
const submit = (body, price, user, pay, status = 201, requestKey = randomUUID()) => send('POST', api + '/standard/bookings', status,
  { ...body, acceptTerms: true, pay, requestKey, priceKey: price.priceKey }, user)
const config = (date, capacities) => send('PUT', api + '/admin/availability/' + date, 200, { capacities }, 'admin')
const payPath = (id) => '/api/bookings/' + id
const checkout = (id, user) => send('GET', payPath(id) + '/payment', 200, null, user)
async function transfer(id, user, amt, reference, status = 201) {
  return send('POST', payPath(id) + '/transfers', status, { amountPaise: amt, reference, method: 'bank' }, user)
}
async function verify(id, user, reference) {
  const state = (await send('GET', payPath(id), 200, null, user)).data
  const attempt = state.payment.transfers.find((item) => item.reference === reference.toUpperCase())
  assert.ok(attempt, 'Submitted transfer appears in the customer’s ledger')
  await send('PATCH', payPath(id) + '/transfers/' + attempt.id, 200, { decision: 'approved' }, 'admin')
  const pdf = await send('GET', payPath(id) + '/my-receipts/' + attempt.id, 200, null, user)
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
}

assert.equal((await estimate(fields, first)).checkout.available, false)
await send('GET', api + '/admin/availability/' + date, 401, null, first)
await config(date, { bookings: 1, sedan: 1, 'guide-hindi': 1 })
const quote = await estimate(fields, first)
const otherQuote = await estimate(fields, second)
assert.equal(quote.checkout.advancePaise, 62475)
assert.equal(quote.checkout.available, true)
const keys = [randomUUID(), randomUUID()]
const race = await Promise.all([submit(fields, quote, first, 'advance', [201, 409], keys[0]), submit(fields, otherQuote, second, 'advance', [201, 409], keys[1])])
assert.deepEqual(race.map(({status}) => status).sort((a, b) => a - b), [201, 409])
const index = race[0].status === 201 ? 0 : 1
const [owner, other] = index === 0 ? [first, second] : [second, first]
const id = race[index].bookingId
assert.equal((await submit(fields, index === 0 ? quote : otherQuote, owner, 'advance', 200, keys[index])).bookingId, id)
await send('GET', payPath(id), 404, null, other)
await send('PUT', api + '/admin/availability/' + date, 409, { capacities: { sedan: 0 } }, 'admin')
await send('PUT', api + '/admin/availability/' + day(8), 200, {
  endDay: day(9), capacities: { sedan: 2, 'hotel-standard': 3, 'guide-hindi': 1 },
}, 'admin')
for (const offset of [8, 9]) {
  const calendar = await send('GET', api + '/admin/availability/' + day(offset), 200, null, 'admin')
  assert.equal(calendar.capacities.find((entry) => entry.resource === 'hotel-standard').capacity, 3)
}
await send('PUT', api + '/admin/availability/' + day(9), 409, { endDay: date, capacities: { sedan: 0 } }, 'admin')
const unchanged = await send('GET', api + '/admin/availability/' + day(9), 200, null, 'admin')
assert.equal(unchanged.capacities.find((entry) => entry.resource === 'sedan').capacity, 2)
const calendarRange = await send('GET', api + '/admin/availability/' + day(9), 200, null, 'admin')
const firstRangeDay = new Date(day(9))
const lastRangeDay = new Date(Date.UTC(firstRangeDay.getUTCFullYear(), firstRangeDay.getUTCMonth() + 4, firstRangeDay.getUTCDate()))
if (lastRangeDay.getUTCDate() !== firstRangeDay.getUTCDate()) lastRangeDay.setUTCDate(0)
const rangeEnd = lastRangeDay.toISOString().slice(0, 10)
assert.equal(calendarRange.maxRangeEnd, rangeEnd)
await send('PUT', api + '/admin/availability/' + day(9), 200, { endDay: rangeEnd, capacities: { 'hotel-budget': 2 } }, 'admin')
for (const date of [day(9), day(40), rangeEnd]) {
  const calendar = await send('GET', api + '/admin/availability/' + date, 200, null, 'admin')
  assert.equal(calendar.capacities.find((entry) => entry.resource === 'hotel-budget').capacity, 2)
}
const overRange = new Date(lastRangeDay.getTime() + 86400000).toISOString().slice(0, 10)
await send('PUT', api + '/admin/availability/' + day(9), 400, { endDay: overRange, capacities: { 'hotel-budget': 0 } }, 'admin')
assert.equal((await checkout(id, owner)).data.checkout.dueNow, 624.75)
const ref = 'DEMO' + randomUUID().replaceAll('-', '').slice(0, 16)
await transfer(id, owner, 249900, ref, 400)
await transfer(id, owner, 62475, ref)
await transfer(id, owner, 62475, ref, 200)
assert.equal((await checkout(id, owner)).data.status, 'pending')
await send('DELETE', payPath(id) + '/mine', 409, null, owner)
await send('PATCH', payPath(id) + '/mine/cancel', 409, null, owner)
await send('POST', payPath(id) + '/mine/cancellation-request', 409, {}, owner)
useFixture((db) => db.prepare("UPDATE bookings SET payload=json_set(payload,'$.tourismCheckout.expires',1),version=version+1 WHERE json_extract(payload,'$.bookingId')=?").run(id))
assert.equal((await estimate(fields, other)).checkout.available, false, 'A submitted transfer still reserves the inventory after the unpaid hold window')
assert.equal((await send('GET', api + '/admin/bookings?stage=payments', 200, null, 'admin')).data[0].bookingId, id)
await verify(id, owner, ref)
let state = (await checkout(id, owner)).data
assert.equal(state.status, 'confirmed')
assert.equal(state.payment.remainingAmount, 1874.25)
assert.equal(state.checkout.dueNow, 1874.25)
assert.ok(state.checkout.balanceDeadline)
assert.equal((await send('GET', api + '/admin/bookings?stage=balance', 200, null, 'admin')).data[0].bookingId, id)
await transfer(id, owner, 187426, 'DEMOOVERPAY12', 400)
const balanceRef = 'BALANCE' + randomUUID().replaceAll('-', '').slice(0, 16)
await transfer(id, owner, 187425, balanceRef)
await verify(id, owner, balanceRef)
state = (await send('GET', payPath(id), 200, null, owner)).data
assert.equal(state.payment.transfers.length, 2)
assert.equal(state.payment.remainingAmount, 0)
const notices = (await send('GET', '/api/notifications', 200, null, owner)).items.map((item) => item.kind)
for (const kind of ['booking_confirmed', 'receipt_available', 'payment_submitted', 'payment_verified', 'tour_balance_paid']) assert.ok(notices.includes(kind), kind)
// Start the next scenario with a clean rate-limit window on the isolated fixture.
useFixture((db) => db.exec('DELETE FROM request_limits'))

const custom = { ...fields, date: customDate, custom: { area: 'Gaya Ji', duration: 1, stops: ['vishnupad-temple'] }, services: [{ id: 'guide-hindi' }] }
await estimate(custom, other, 409)
const policy = {
  advanceEnabled: true, percentage: 25, minimumPaise: 0, balanceDays: 1,
  custom: { 'Gaya Ji': { enabled: true, packageId: fields.packageId, basePaise: 220000, vehicleId: 'sedan', maxStopsPerDay: 6,
    maxDistanceKm: 80, maxHours: 8, allowedStops: ['vishnupad-temple'], included: ['Local sightseeing'] } },
}
await send('PUT', api + '/admin/checkout', 200, policy, 'admin')
await config(customDate, { bookings: 1, sedan: 1, 'guide-hindi': 1 })
const customQuote = await estimate(custom, other)
assert.equal(customQuote.totalPaise, 310000)
await estimate({ ...custom, custom: { ...custom.custom, stops: ['mahabodhi-temple'] } }, other, 409)
policy.custom['Gaya Ji'].includedAddons = ['guide-hindi']
await send('PUT', api + '/admin/checkout', 200, policy, 'admin')
await submit(custom, customQuote, other, 'full', 409)
const included = await estimate(custom, other)
assert.equal(included.totalPaise, 220000)
assert.equal(included.items.find((item) => item.label.includes('Hindi')).amountPaise, 0)
const customId = (await submit(custom, included, other, 'full')).bookingId
await transfer(customId, other, 220000, ref, 409)
const fullRef = 'FULL' + randomUUID().replaceAll('-', '').slice(0, 16)
await transfer(customId, other, 220000, fullRef)
await verify(customId, other, fullRef)
assert.equal((await checkout(customId, other)).data.status, 'confirmed')
assert.equal((await checkout(customId, other)).data.payment.remainingAmount, 0)
const manual = await send('POST', api + '/enquiries', 201, {
  packageId: 'customized-private-tour', date: customDate, duration: 1, adults: 8, children: 0,
  pickup: 'Patna Airport', drop: 'Hotel', accommodation: 'No hotel required', transport: 'Larger group vehicle', guide: 'Not required',
}, other)
assert.match(manual.reference, /^MYT-/)

await config(thirdDate, { bookings: 1, sedan: 1 })
const future = { ...fields, date: thirdDate }
const expiring = (await submit(future, await estimate(future, other), other, 'advance')).bookingId
useFixture((db) => {
  const row = db.prepare("UPDATE bookings SET payload=json_set(payload,'$.tourismCheckout.expires',1),version=version+1 WHERE json_extract(payload,'$.bookingId')=? RETURNING id").get(expiring)
  db.prepare('UPDATE tourism_reservations SET expires=1 WHERE booking=?').run(row.id)
})
assert.equal((await checkout(expiring, other)).payment, null)
await transfer(expiring, other, 62475, 'DEMOEXPIRED1', 409)
assert.equal((await estimate(future, owner)).checkout.available, true)
useFixture((db) => db.exec('DELETE FROM request_limits'))
const twoDay = {
  ...fields, date: day(18), drop: 'Hotel · Local stay',
  custom: { area: 'Bodh Gaya', duration: 2, stops: ['mahabodhi-temple', 'great-buddha-statue'], vehicle: 'vehicle-suv' },
  services: [{ id: 'vehicle-suv' }, { id: 'hotel-premium', rooms: 1, nights: 1 }, { id: 'guide-english' }, { id: 'meal-full' }],
}
const bodh = { ...defaults.custom['Bodh Gaya'], maxDuration: 7 }
const both = { ...defaults.custom['Both cities'], maxDuration: 7 }
policy.custom = { ...policy.custom, 'Bodh Gaya': bodh, 'Both cities': both }
await send('PUT', api + '/admin/checkout', 200, policy, 'admin')
await config(day(18), { bookings: 1, 'vehicle-suv': 1, 'hotel-premium': 1, 'guide-english': 1, 'meal-full': 2 })
const missingDay = await estimate(twoDay, owner)
assert.equal(missingDay.checkout.available, false)
assert.ok(missingDay.checkout.reason.includes(day(19)))
await config(day(19), { bookings: 1, 'vehicle-suv': 1, 'guide-english': 1, 'meal-full': 2 })
const multi = await estimate(twoDay, owner)
assert.equal(multi.checkout.available, true)
assert.equal(multi.totalPaise, 2109300)
assert.equal(multi.checkout.advancePaise, 527325)
assert.equal(multi.itinerary.length, 2)
assert.match(multi.inclusions.join(' '), /Premium SUV .*Premium hotel .*English-speaking guide .*Full meal plan/)
assert.doesNotMatch(multi.inclusions.join(' '), /private AC sedan/i)
const seven = await estimate({ ...twoDay, services: [], custom: { ...twoDay.custom, duration: 7, vehicle: 'sedan' } }, owner)
assert.equal(seven.itinerary.length, 7)
assert.equal(seven.totalPaise, 299900 * 7)
await estimate({ ...twoDay, pickup: 'Hotel · Patna', custom: { ...twoDay.custom } }, owner, 409)
const mixed = await estimate({ ...twoDay, services: [], custom: { area: 'Both cities', duration: 1, stops: ['vishnupad-temple', 'mahabodhi-temple'], vehicle: 'sedan' } }, owner, 409)
assert.match(mixed.message, /at least 2 days/)
bodh.maxDuration = 1
await send('PUT', api + '/admin/checkout', 200, policy, 'admin')
assert.match((await estimate(twoDay, owner, 409)).message, /up to 1 day online/)
bodh.maxDuration = 7
await send('PUT', api + '/admin/checkout', 200, policy, 'admin')
const multiKey = randomUUID()
const multiId = (await submit(twoDay, multi, owner, 'advance', 201, multiKey)).bookingId
assert.equal((await submit(twoDay, multi, owner, 'advance', 200, multiKey)).bookingId, multiId)
assert.equal((await estimate(twoDay, other)).checkout.available, false)
await send('GET', payPath(multiId) + '/confirmation', 404, null, owner)
const multiRef = 'MULTIDAY' + randomUUID().replaceAll('-', '').slice(0, 16)
await transfer(multiId, owner, 527325, multiRef)
await verify(multiId, owner, multiRef)
await send('GET', payPath(multiId) + '/confirmation', 404, null, other)
const confirmation = await send('GET', payPath(multiId) + '/confirmation', 200, null, owner)
assert.equal(confirmation.subarray(0, 5).toString(), '%PDF-')
if (process.env.TOURISM_CONFIRMATION_SAMPLE) writeFileSync(process.env.TOURISM_CONFIRMATION_SAMPLE, confirmation)
useFixture((db) => db.exec('DELETE FROM request_limits'))
const preview = (body, auth = owner, status = 200) => send('POST', api + '/checkout/preview', status, body, auth)
await preview(twoDay, '', 401)
const problems = await preview({
  ...twoDay, date: '2020-01-01', adults: 4, luggage: 3, phone: '12', pickup: 'Patna Airport',
  custom: { ...twoDay.custom, vehicle: 'sedan', stops: ['mahabodhi-temple', 'vishnupad-temple'] },
  services: [{ id: 'hotel-premium', rooms: 1, nights: 3 }, { id: 'meal-full' }, { id: 'meal-lunch' }],
})
for (const field of ['date', 'vehicle', 'hotel', 'route', 'pickup', 'contact', 'meal']) {
  assert.ok(problems.issues.some((entry) => entry.field === field), 'Expected independent issue for ' + field)
}
assert.match(problems.issues.find((entry) => entry.field === 'route').message, /Vishnupad Temple/)
assert.equal(problems.issues.find((entry) => entry.rooms)?.rooms, 2)

const combinedDate = day(25)
const combined = {
  ...fields, packageId: 'gaya-bodh-gaya-complete-tour', date: combinedDate, adults: 4, luggage: 3,
  services: [{ id: 'vehicle-suv' }, { id: 'hotel-standard', rooms: 2, nights: 2 }, { id: 'meal-lunch' }],
}
const customCombined = { ...combined, custom: { area: 'Both cities', duration: 3,
  stops: ['vishnupad-temple', 'mahabodhi-temple'], vehicle: 'vehicle-suv' } }
for (const offset of [25, 26, 27]) {
  await config(day(offset), { bookings: 2, 'vehicle-mpv': 1, 'vehicle-suv': 1, 'meal-lunch': offset === 27 ? 3 : 8,
    'hotel-standard': offset === 26 ? 1 : 2 })
}
const failedTrip = await preview(customCombined)
assert.equal(failedTrip.issues.find((entry) => entry.resource === 'hotel-standard').dates[0], day(26))
assert.equal(failedTrip.issues.find((entry) => entry.resource === 'meal-lunch').dates[0], day(27))
assert.ok(!failedTrip.availableDates.includes(combinedDate))
await config(day(26), { 'hotel-standard': 2 })
await config(day(27), { 'meal-lunch': 4 })
const ready = await preview(customCombined)
assert.deepEqual(ready.issues, [])
assert.equal(ready.estimate.items.find((item) => item.label === 'Additional sightseeing').amountPaise, 299900)
assert.equal(ready.estimate.items.find((item) => item.label.includes('SUV')).quantity, 3)
assert.equal(ready.estimate.items.find((item) => item.label.includes('Standard hotel')).quantity, 4)
assert.equal(ready.estimate.items.find((item) => item.label === 'Lunch').quantity, 12)
assert.ok(ready.availableDates.includes(combinedDate))
assert.equal(ready.recommendation.id, 'vehicle-mpv')
const standardThree = { ...combined, services: [...combined.services, { id: 'extra-sightseeing', days: 1 }] }
const standardPreview = await preview(standardThree)
assert.deepEqual(standardPreview.issues, [])
assert.equal(standardPreview.estimate.totalPaise, (await estimate(standardThree, owner)).totalPaise)
assert.equal(standardPreview.estimate.items.find((item) => item.label.includes('sightseeing')).amountPaise, 299900)
const distantDate = day(65)
await config(distantDate, { bookings: 2, sedan: 2, 'guide-hindi': 2 })
const dates = await preview({ ...fields, date: day(39), services: [{ id: 'guide-hindi' }] })
assert.ok(!dates.availableDates.includes(day(39)))
assert.ok(dates.suggestions.includes(distantDate), 'Offer matching dates beyond the initial search window')
const fixedPolicy = { ...policy, advanceType: 'fixed', fixedAdvancePaise: 100000, balanceAtCompletion: true }
await send('PUT', api + '/admin/checkout', 200, fixedPolicy, 'admin')
const fixedCheckout = await estimate(customCombined, owner)
assert.equal(fixedCheckout.checkout.advancePaise, 100000)
assert.equal(fixedCheckout.checkout.balanceDeadline, day(27) + 'T18:29:59.000Z')
await send('PUT', api + '/admin/checkout', 200, policy, 'admin')
const { paymentMode, packages } = await send('GET', '/api/bookings/config', 200)
assert.equal(paymentMode, 'demo')
assert.deepEqual(Object.keys(packages).sort(), ['Gold', 'Platinum', 'Silver'])
console.log('Direct checkout passed: concurrent capacity, expiry, one-to-seven-day custom pricing, daily capacity, advance and balance, full payment, duplicate and overpayment rejection, PDF confirmation and receipts, notifications, and admin queues.')

useFixture((db) => db.exec('DELETE FROM request_limits'))
const ownPath = (bookingId) => payPath(bookingId) + '/mine'
const myTrip = async (bookingId, user) => (await send('GET', payPath(bookingId), 200, null, user)).data
const removeTrip = (bookingId, user, expected = 204) => send('DELETE', ownPath(bookingId), expected, null, user)
const cancelRequest = (bookingId, user, expected = 204) => send('PATCH', ownPath(bookingId) + '/cancel', expected, null, user)
const cancellation = (bookingId, user, expected) => send('POST', ownPath(bookingId) + '/cancellation-request', expected, { reason: 'Isolated Demo review' }, user)
const recordAndHolds = (bookingId) => useFixture((db) => {
  const row = db.prepare("SELECT id,payload FROM bookings WHERE json_extract(payload,'$.bookingId')=?").get(bookingId)
  return { record: JSON.parse(row.payload), holds: db.prepare('SELECT count(*) AS total FROM tourism_reservations WHERE booking=?').get(row.id).total }
})

assert.equal((await myTrip(expiring, other)).actions.delete, true)
assert.equal((await myTrip(expiring, other)).checkout.dueNow, 0)
await removeTrip(expiring, other)
await send('GET', payPath(expiring) + '/payment', 404, null, other)

const forDeletion = { ...fields, date: day(80), services: [{ id: 'guide-hindi' }] }
await config(forDeletion.date, { bookings: 1, sedan: 1, 'guide-hindi': 1 })
const deletionPrice = await estimate(forDeletion, owner)
const deletionKey = randomUUID()
const deletionId = (await submit(forDeletion, deletionPrice, owner, 'advance', 201, deletionKey)).bookingId
assert.equal((await checkout(deletionId, owner)).data.status, 'pending')
assert.equal((await myTrip(deletionId, owner)).actions.delete, true)
assert.equal(recordAndHolds(deletionId).holds, 3)
await removeTrip(deletionId, null, 401)
await removeTrip(deletionId, other, 404)
await removeTrip(deletionId, owner)
await removeTrip(deletionId, owner)
await send('GET', payPath(deletionId), 404, null, owner)
await send('GET', payPath(deletionId) + '/payment', 404, null, owner)
await transfer(deletionId, owner, deletionPrice.checkout.advancePaise, 'DEMOCLOSED12', 404)
await submit(forDeletion, deletionPrice, owner, 'advance', 409, deletionKey)
const archived = recordAndHolds(deletionId)
assert.equal(archived.holds, 0)
assert.equal(archived.record.status, 'cancelled')
assert.ok(archived.record.customerArchivedAt)
assert.equal(archived.record.statusHistory.at(-1).actor, 'customer')
for (const path of ['/api/bookings/mine?service=all', api + '/standard/bookings/mine']) {
  assert.ok(!(await send('GET', path, 200, null, owner)).data.some((trip) => trip.bookingId === deletionId))
}
assert.ok((await send('GET', api + '/admin/bookings?stage=cancelled&search=' + deletionId, 200, null, 'admin')).data
  .some((trip) => trip.bookingId === deletionId && trip.customerArchivedAt))

const freshPrice = await estimate(forDeletion, owner)
const racingId = (await submit(forDeletion, freshPrice, owner, 'advance')).bookingId
const [removal, submission] = await Promise.all([
  removeTrip(racingId, owner, [204, 409]),
  transfer(racingId, owner, freshPrice.checkout.advancePaise, 'DEMO' + randomUUID().replaceAll('-', '').slice(0, 20), [201, 404, 409]),
])
assert.equal(removal.status === 204, submission.status !== 201)
assert.equal(recordAndHolds(racingId).holds, removal.status === 204 ? 0 : 3)
if (submission.status === 201) {
  assert.equal((await myTrip(racingId, owner)).actions.underVerification, true)
  await cancelRequest(racingId, owner, 409)
  await removeTrip(racingId, owner, 409)
  await cancellation(racingId, owner, 409)
}

await removeTrip(multiId, owner, 409)
await cancellation(multiId, other, 404)
const requested = await cancellation(multiId, owner, 201)
assert.equal((await cancellation(multiId, owner, 200)).thread, requested.thread)
assert.equal((await myTrip(multiId, owner)).cancellationThread, requested.thread)
assert.equal((await myTrip(multiId, owner)).status, 'confirmed')
const threadPath = '/api/enquiries/mine?thread=' + requested.thread
assert.match((await send('GET', threadPath, 200, null, owner)).data[0].message, new RegExp(multiId))
assert.equal((await send('GET', threadPath, 200, null, other)).data.length, 0)

useFixture((db) => db.exec('DELETE FROM request_limits'))
const regular = { ...fields, checkout: false }
const unreviewed = (await submit(regular, await estimate(regular, owner), owner, undefined)).bookingId
assert.equal((await myTrip(unreviewed, owner)).actions.cancel, true)
await cancelRequest(unreviewed, other, 404)
await cancelRequest(unreviewed, owner)
await cancelRequest(unreviewed, owner)
assert.equal((await myTrip(unreviewed, owner)).status, 'cancelled')

const pindBody = { packageType: 'Silver', peopleCount: 1, travelDate: day(5) }
for (const payByTransfer of [true, false]) {
  const booking = (await send('POST', '/api/bookings', 201, { ...pindBody, requestKey: randomUUID(), payByTransfer }, other)).data
  assert.equal(booking.actions[payByTransfer ? 'delete' : 'cancel'], true)
  if (payByTransfer) {
    await removeTrip(booking.bookingId, other)
    await send('GET', payPath(booking.bookingId) + '/payment', 404, null, other)
  } else {
    await cancelRequest(booking.bookingId, other)
    assert.equal((await myTrip(booking.bookingId, other)).status, 'cancelled')
  }
}

const planner = { ...fields, date: day(42), packageId: 'bodh-gaya-explorer', requestKey: randomUUID(), duration: 1,
  destinations: ['mahabodhi-temple'], transport: 'Sedan', accommodation: 'No hotel required', guide: 'Not required',
  planner: { area: 'Bodh Gaya', group: 'Family', pace: 'Relaxed', dateFlexible: true, luggage: 1, meals: [] } }
const enquiry = (await send('POST', api + '/enquiries', 201, planner, owner)).reference
const enquiryAdminPath = api + '/admin/enquiries/' + enquiry
const draft = await send('GET', enquiryAdminPath + '/draft', 200, null, 'admin')
await send('PUT', enquiryAdminPath + '/quotation', 204, {
  ...draft, servicesConfirmed: true, validUntil: day(5), travelDate: day(42), requestKey: randomUUID(),
}, 'admin')
const quotation = (await send('GET', api + '/enquiries/mine?tour=' + enquiry, 200, null, owner)).data[0].quote
await send('POST', api + '/enquiries/' + enquiry + '/decision', 204, { decision: 'accepted', revision: quotation.revision }, owner)
const committedId = (await send('POST', enquiryAdminPath + '/convert', 201, {}, 'admin')).bookingId
assert.equal((await myTrip(committedId, owner)).actions.delete, false)
assert.equal((await myTrip(committedId, owner)).actions.requestCancellation, true)
await removeTrip(committedId, owner, 409)
await cancellation(committedId, owner, 201)

useFixture((db) => db.exec('DELETE FROM request_limits'))
const customClosureId = (await submit(customCombined, await estimate(customCombined, owner), owner, 'advance')).bookingId
assert.ok(recordAndHolds(customClosureId).holds > 7, 'The multi-day trip holds lodging, meals and transport')
await removeTrip(customClosureId, owner)
assert.equal(recordAndHolds(customClosureId).holds, 0)
assert.equal((await estimate(customCombined, other)).checkout.available, true)
console.log('Customer booking closure passed: expiry, ownership, review cancellation, Pind Daan, payment race, audit, exact inventory release, and paid cancellation requests.')
