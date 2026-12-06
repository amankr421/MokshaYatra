import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import { BookingProvider, useBooking } from '../../context/BookingContext'
import BookingFlow from './BookingFlow'
import { createBooking, fetchBookingConfig, submitTransfer } from '../../services/api'

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    getToken: () => 'signed-in-customer',
    currentUser: { id: 'customer', firstName: 'Test', lastName: 'Pilgrim', phone: '9999999999', email: 'traveller@example.test' },
  }),
}))
vi.mock('../../services/api', () => ({
  createBooking: vi.fn(), fetchBookingConfig: vi.fn(), fetchPaymentSummary: vi.fn(), submitTransfer: vi.fn(),
}))

const booking = {
  bookingId: 'MY-TEST-123', peopleCount: 1, travelDate: '2090-01-01', status: 'pending',
  package: { type: 'Gold', price: 15000 },
  payment: { status: 'not_submitted', paidAmount: 0, remainingAmount: 15000 },
}

function Demo() {
  const { startBooking } = useBooking()
  return <><button type="button" onClick={() => startBooking('Gold')}>Book Gold</button><BookingFlow /></>
}

beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  }
  fetchBookingConfig.mockResolvedValue({ packages: { Gold: 15000 }, paymentMethods: ['upi', 'bank'] })
})

test('creates a booking before showing UPI and keeps failed submissions retryable', async () => {
  createBooking.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
    data: booking, bookingAccess: null,
    payment: {
      methods: ['upi', 'bank'], upi: 'testing@example', demo: false,
      bank: { name: 'Test Bank', beneficiary: 'Test', ifsc: 'TEST0000012', account: '123456789012' },
    },
  })
  submitTransfer.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
    data: { ...booking, payment: { ...booking.payment, status: 'pending' } },
  })
  const user = userEvent.setup()
  render(<MemoryRouter><BookingProvider><Demo /></BookingProvider></MemoryRouter>)
  await user.click(screen.getByRole('button', { name: 'Book Gold' }))
  expect(screen.getByLabelText('Full name')).toHaveValue('Test Pilgrim')
  expect(screen.getByLabelText('Mobile number')).toHaveValue('9999999999')
  expect(screen.getByLabelText('Email address')).toHaveValue('traveller@example.test')
  expect(screen.getByLabelText('Email address')).toHaveAttribute('readonly')
  await user.type(screen.getByLabelText('Travel date'), '2090-01-01')
  await user.click(screen.getByRole('button', { name: 'Continue to payment' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Please try again')
  expect(screen.queryByText('testing@example')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Full name')).toHaveValue('Test Pilgrim')
  await user.click(screen.getByRole('button', { name: 'Continue to payment' }))
  expect(await screen.findByText('testing@example')).toBeInTheDocument()
  expect(createBooking.mock.calls[0][0].requestKey).toBe(createBooking.mock.calls[1][0].requestKey)
  await user.click(screen.getByRole('button', { name: 'Bank transfer' }))
  expect(screen.getByText('TEST0000012')).toBeInTheDocument()
  await user.type(screen.getByLabelText('Bank reference (UTR)'), '000123456789')
  await user.type(screen.getByLabelText('Amount transferred (₹)'), '5000.25')
  await user.click(screen.getByRole('button', { name: 'Submit for verification' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Please try again')
  expect(screen.getByLabelText('Bank reference (UTR)')).toHaveValue('000123456789')
  await user.click(screen.getByRole('button', { name: 'Submit for verification' }))
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Payment submitted for verification' })).toBeInTheDocument())
  expect(submitTransfer).toHaveBeenLastCalledWith('MY-TEST-123', { reference: '000123456789', amountPaise: 500025, method: 'bank' }, null, 'signed-in-customer')
  const bookingsLink = screen.getByRole('link', { name: 'Go to My Bookings' })
  expect(bookingsLink).toHaveAttribute('href', '/dashboard')
  await user.click(bookingsLink)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
