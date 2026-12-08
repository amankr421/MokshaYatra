import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { deleteMyBooking } from '../../services/api'
import { BookingActions, bookingSummary, canPay, hasConfirmation, tripStatus } from './CustomerDashboard'

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ getToken: () => 'local-demo-session' }) }))
vi.mock('../../context/BookingContext', () => ({ useBooking: () => ({ bookingClosed: vi.fn() }) }))
vi.mock('../../services/api', async (original) => ({ ...await original(), deleteMyBooking: vi.fn() }))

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
    trip({ customerArchivedAt: '2026-12-08' }),
    trip({ checkout: { expired: true } }),
    trip({}, { status: 'pending', remainingAmount: 250 }),
  ]
  expect(bookingSummary(trips, '2026-12-08')).toEqual({ upcoming: 3, awaiting: 1, confirmed: 1, outstanding: 2250, completed: 1 })
})

it('requires confirmation, then reports successful deletion to the dashboard', async () => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
  deleteMyBooking.mockResolvedValue(undefined)
  const onClosed = vi.fn()
  const user = userEvent.setup()
  const booking = trip({ bookingId: 'MY-DEMO-1', actions: { delete: true } })
  render(<MemoryRouter><BookingActions booking={booking} onClosed={onClosed} /></MemoryRouter>)

  await user.click(screen.getByRole('button', { name: 'Delete Booking' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep booking' }))
  expect(deleteMyBooking).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Delete Booking' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Booking' }))
  expect(deleteMyBooking).toHaveBeenCalledWith(booking.bookingId, 'local-demo-session')
  expect(onClosed).toHaveBeenCalledWith(booking.bookingId, 'delete')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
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
