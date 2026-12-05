import { expect, test } from 'vitest'
import { confirmationMessage, generateBookingsCSV, receiptMessage, whatsappLink } from './adminHelpers'

const booking = {
  name: '=SUM(1,2)', bookingId: 'MY-001', mobile: '+91 99999 99999', email: 'traveller@example.test',
  package: { type: 'Gold', price: 15000 }, peopleCount: 1, travelDate: '2090-01-01',
  status: 'confirmed', payment: {
    status: 'partial',
    transfers: [
      { status: 'approved', reference: '11111111', amountPaise: 500000 },
      { status: 'pending', reference: '22222222', amountPaise: 700000 },
    ],
  },
}

test('uses only verified amounts in WhatsApp receipts and escapes spreadsheet cells', () => {
  const receipt = receiptMessage(booking)
  expect(receipt).toContain('₹5,000')
  expect(receipt).toContain('₹10,000')
  expect(receipt).not.toContain('22222222')
  expect(whatsappLink(booking.mobile, receipt)).toMatch(/^https:\/\/wa.me\/919999999999\?text=/)
  expect(confirmationMessage(booking)).toContain('your MokshaYatra booking is confirmed')
  expect(generateBookingsCSV([booking])).toContain("\"'=SUM(1,2)\"")
})
