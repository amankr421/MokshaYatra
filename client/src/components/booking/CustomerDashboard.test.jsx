import { expect, it } from 'vitest'
import { bookingSummary, canPay, hasConfirmation, tripStatus } from './CustomerDashboard'

const live = { paymentMode: 'live', paymentMethods: ['upi', 'bank'] }
const trip = (overrides = {}, payment = {}) => ({
  status: 'pending', travelDate: '2027-01-12', ...overrides,
  payment: { mode: 'live', status: 'not_submitted', remainingAmount: 1500, paidAmount: 0, ...payment },
})

it('derives customer totals from bookings and leaves cancelled or expired holds out of outstanding payments', () => {
  const trips = [
    trip(),
    trip({ status: 'confirmed' }, { status: 'partial', paidAmount: 1000, remainingAmount: 500 }),
    trip({ status: 'completed', travelDate: '2026-12-01' }, { status: 'approved', paidAmount: 1500, remainingAmount: 0 }),
    trip({ status: 'cancelled' }),
    trip({ checkout: { expired: true } }),
    trip({}, { status: 'pending', remainingAmount: 250 }),
  ]
  expect(bookingSummary(trips, '2026-12-08')).toEqual({ upcoming: 3, awaiting: 1, confirmed: 1, outstanding: 2250, completed: 1 })
})

it('only offers payments or documents when the booking is eligible', () => {
  expect(canPay(trip(), live)).toBe(true)
  for (const booking of [trip({ status: 'cancelled' }), trip({ checkout: { expired: true } }),
    trip({}, { status: 'pending' }), trip({}, { remainingAmount: 0 }), trip({}, { mode: 'demo' })]) {
    expect(canPay(booking, live)).toBeFalsy()
  }
  expect(tripStatus(trip({}, { status: 'pending' }))[0]).toBe('Verification pending')
  expect(hasConfirmation(trip({ status: 'confirmed' }, { transfers: [{ status: 'pending' }] }))).toBe(false)
  expect(hasConfirmation(trip({ status: 'completed' }, { transfers: [{ status: 'approved' }] }))).toBe(true)
})
