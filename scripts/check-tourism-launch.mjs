import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'

const base = 'http://127.0.0.1:4497'
const password = 'D1-fixture-only-password'
const day = (offset) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() + offset * 86400000)
const expectError = 400
let cookie, token
async function send(method, path, status, fields, access) {
  const response = await fetch(base + path, { method, signal: AbortSignal.timeout(10000), headers: {
    Origin: base, ...(fields && { 'Content-Type': 'application/json' }),
    ...(access === 'admin' && { cookie }), ...(access === 'customer' && { Authorization: 'Bearer ' + token }),
  }, ...(fields && { body: JSON.stringify(fields) }) })
  assert.equal(response.status, status, method + ' ' + path + ' ' + (await response.clone().text()).slice(0, 180))
  if (path === '/api/admin/login') cookie = response.headers.getSetCookie().find((value) => value.startsWith('mokshayatra_admin_session=')).split(';')[0]
  if (response.status === 204) return
  return response.headers.get('content-type')?.includes('application/pdf')
    ? Buffer.from(await response.arrayBuffer()) : response.json()
}
async function customer() {
  const email = 'tour-launch-' + randomUUID().slice(0, 8) + '@example.test'
  await send('POST', '/api/auth/register', 201, { firstName: 'Aarav', lastName: 'Sharma', phone: '9876543210', email, password })
  return (await send('POST', '/api/auth/login', 200, { email, password })).token
}
const counter = Buffer.alloc(8)
counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
const digest = createHmac('sha1', '12345678901234567890').update(counter).digest()
const code = String((digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0')
await send('POST', '/api/admin/login', 200, { email: 'operator@example.test', password, code })
token = await customer()
const validationToken = token
const tourism = '/api/tourism'
const matrix = {
  'guide-hindi': [900,1200,1200], 'guide-english': [1500,1800,1800],
  'vehicle-mpv': [900,1000,1000], 'vehicle-suv': [1600,1800,1800],
  'hotel-budget': [1299,1699,1699], 'hotel-standard': [2199,2699,2699], 'hotel-premium': [3499,4499,4499],
  'meal-breakfast': [199,249,249], 'meal-lunch': [299,349,349], 'meal-dinner': [299,349,349], 'meal-full': [699,849,849],
  'gaya-airport-sedan': [999,1099,1099], 'extra-sightseeing': [2499,2999,2999],
}
const { packages } = await send('GET', tourism + '/standard/options', 200)
assert.equal(packages.length, 3)
const estimate = (fields, status = 200) => send('POST', tourism + '/standard/estimate', status, fields, 'customer')
const baseFields = { date: day(8), name: 'Aarav Sharma', phone: '9876543210', pickup: 'Gaya Junction', drop: 'Hotel', luggage: 2, adults: 2, children: 0 }
for (const [index, pack] of packages.entries()) {
  const duration = [1,1,2][index]
  const groupPrice = [2499,2999,5999][index]
  assert.equal(pack.pricePaise, 100 * groupPrice)
  assert.equal(pack.days.length, duration)
  assert.equal(pack.standard.enabled, true)
  assert.equal(pack.standard.maxPeople, 4)
  assert.equal(pack.standard.leadDays, duration)
  assert.equal(pack.standard.addons.length, Object.keys(matrix).length)
  for (const addon of pack.standard.addons) assert.equal(addon.amountPaise, matrix[addon.id][index] * 100, addon.id)
  const fields = { ...baseFields, packageId: pack.id, services: [
    { id: 'vehicle-mpv' }, { id: 'guide-hindi' }, { id: 'hotel-budget', rooms: 1, nights: duration, checkIn: day(8), checkOut: day(8 + duration) },
    { id: 'meal-breakfast' }, { id: 'meal-lunch' },
  ] }
  const total = groupPrice + duration * (matrix['vehicle-mpv'][index] + matrix['guide-hindi'][index] + matrix['hotel-budget'][index] +
    2 * (matrix['meal-breakfast'][index] + matrix['meal-lunch'][index]))
  assert.equal((await estimate(fields)).totalPaise, total * 100)
}
const [gaya, bodh] = packages
const fields = { ...baseFields, packageId: gaya.id, services: [] }
assert.equal((await estimate({ ...fields, services: [{ id: 'extra-sightseeing', days: 1 }, { id: 'guide-english' }] })).totalPaise, 799800)
for (const values of [
  { services: [{ id: 'meal-full' }, { id: 'meal-dinner' }] }, { services: [{ id: 'meal-dinner' }, { id: 'meal-dinner' }] },
  { adults: 5, services: [{ id: 'vehicle-mpv' }] }, { luggage: 3 }, { luggage: 5, services: [{ id: 'vehicle-suv' }] },
  { services: [{ id: 'hotel-budget', rooms: 1, nights: 1, checkIn: day(8), checkOut: day(10) }] },
  { pickup: 'Patna Airport', airportPickup: true, services: [{ id: 'gaya-airport-sedan', transfers: 1 }] },
  { pickup: 'Gaya International Airport', airportPickup: true, services: [{ id: 'gaya-airport-sedan', transfers: 2 }] },
  { pickup: 'Gaya International Airport', airportPickup: true, services: [{ id: 'gaya-airport-sedan', transfers: 1 }, { id: 'vehicle-mpv' }] },
]) await estimate({ ...fields, ...values }, expectError)
const exits = { pickup: 'Gaya International Airport', drop: 'Gaya Airport', airportPickup: true, airportDrop: true }
assert.equal((await estimate({ ...fields, ...exits, services: [{ id: 'gaya-airport-sedan', transfers: 2 }] })).totalPaise, gaya.pricePaise + 199800)

token = await customer()
const customerToken = token
const original = await estimate(fields)
const submission = { ...fields, priceKey: original.priceKey, acceptTerms: true, requestKey: randomUUID() }
const { bookingId } = await send('POST', tourism + '/standard/bookings', 201, submission, 'customer')
assert.equal((await send('POST', tourism + '/standard/bookings', 200, submission, 'customer')).bookingId, bookingId)
const order = '/api/bookings/' + bookingId
const staff = tourism + '/admin/bookings/' + bookingId
const decision = tourism + '/standard/bookings/' + bookingId + '/price-offer'
await send('PATCH', staff + '/availability', 409, { action: 'payment_requested' }, 'admin')
await send('POST', staff + '/price-offer', 204, { totalPaise: 269900, reason: '₹200 parking after confirming the requested route.' }, 'admin')
assert.equal((await send('GET', order + '/payment', 200, null, 'customer')).payment, null)
await send('PATCH', staff + '/availability', 409, { action: 'payment_requested' }, 'admin')
const offered = (await send('GET', order, 200, null, 'customer')).data.tourismPriceOffer
await send('POST', decision, 409, { accept: true, revision: 'stale' }, 'customer')
token = validationToken
await send('POST', decision, 404, { accept: true, revision: offered.revision }, 'customer')
token = customerToken
await send('POST', decision, 204, { accept: true, revision: offered.revision }, 'customer')
await send('POST', decision, 204, { accept: true, revision: offered.revision }, 'customer')
const updated = (await send('GET', order, 200, null, 'customer')).data
assert.equal(updated.tourismPricing.totalPaise, gaya.pricePaise)
assert.equal(updated.package.price, 2699)
await send('PATCH', staff + '/availability', 204, { action: 'payment_requested' }, 'admin')
assert.equal((await send('GET', order + '/payment', 200, null, 'customer')).payment.demo, true)
async function receipt(path, totalPaise) {
  const transfer = { reference: 'DEMO' + randomUUID().replaceAll('-', '').slice(0, 16), method: 'bank', amountPaise: totalPaise }
  await send('POST', path + '/transfers', 201, transfer, 'customer')
  const transferId = (await send('GET', path, 200, null, 'customer')).data.payment.transfers[0].id
  await send('PATCH', path + '/transfers/' + transferId, 200, { decision: 'approved' }, 'admin')
  const pdf = await send('GET', path + '/my-receipts/' + transferId, 200, null, 'customer')
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
}
await receipt(order, 269900)
assert.equal((await send('GET', order, 200, null, 'customer')).data.status, 'confirmed')
assert.equal((await send('GET', '/api/notifications', 200, null, 'customer')).items.filter((notice) => notice.kind === 'tour_price_offer').length, 1)

token = customerToken
const plan = { ...baseFields, packageId: bodh.id, requestKey: randomUUID(), duration: 1, destinations: ['mahabodhi-temple'],
  transport: 'MPV', accommodation: 'Budget', guide: 'Requested', language: 'Hindi', meals: true,
  planner: { area: 'Bodh Gaya', group: 'Family', pace: 'Relaxed', dateFlexible: true, luggage: 2, rooms: 1, nights: 1, meals: ['meal-lunch'] } }
const { reference } = await send('POST', tourism + '/enquiries', 201, plan, 'customer')
assert.equal((await send('POST', tourism + '/enquiries', 200, plan, 'customer')).reference, reference)
const enquiry = tourism + '/admin/enquiries/' + reference
const draft = await send('GET', enquiry + '/draft', 200, null, 'admin')
assert.equal(draft.items.length, 5)
assert.match(draft.journey, /Mahabodhi Temple/)
const quotation = { ...draft, servicesConfirmed: true, validUntil: day(4), travelDate: day(9), requestKey: randomUUID() }
await send('PUT', enquiry + '/quotation', 204, quotation, 'admin')
const accepted = (await send('GET', tourism + '/enquiries/mine?tour=' + reference, 200, null, 'customer')).data[0].quote
assert.equal(accepted.travelDate, day(9))
await send('POST', tourism + '/enquiries/' + reference + '/decision', 204, { decision: 'accepted', revision: accepted.revision }, 'customer')
const converted = await send('POST', enquiry + '/convert', 201, {}, 'admin')
await receipt('/api/bookings/' + converted.bookingId, accepted.totalPaise)

const pricing = (await send('GET', tourism + '/admin/pricing', 200, null, 'admin')).packages.find((item) => item.id === gaya.id)
await send('PUT', tourism + '/admin/pricing/' + gaya.id, 200, { ...pricing.standard,
  addons: pricing.standard.addons.map((addOn) => addOn.id === 'guide-hindi' ? { ...addOn, enabled: false } : addOn),
}, 'admin')
token = customerToken
await estimate({ ...fields, services: [{ id: 'guide-hindi' }] }, 400)
await send('PUT', tourism + '/admin/pricing/' + gaya.id, 200, { ...pricing.standard, enabled: false }, 'admin')
await estimate(fields, 409)
await send('PUT', tourism + '/admin/pricing/' + gaya.id, 200, pricing.standard, 'admin')
const basePath = tourism + '/admin/pricing/' + gaya.id + '/package'
await send('PATCH', basePath, 200, { pricePaise: 259900, priceApproved: true, inclusions: pricing.inclusions }, 'admin')
assert.equal((await estimate(fields)).totalPaise, 259900)
assert.equal((await send('GET', order, 200, null, 'customer')).data.tourismPricing.totalPaise, gaya.pricePaise)
await send('PATCH', basePath, 200, { pricePaise: gaya.pricePaise, priceApproved: true, inclusions: pricing.inclusions }, 'admin')
console.log('Validated all three package configurations and 39 rates, standard and custom checkout, revised-price acceptance, receipts, notifications, and disabled service and package behavior.')
