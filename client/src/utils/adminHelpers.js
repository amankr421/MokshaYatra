const BOOKING_LABELS = {
  pending: { text: 'Requested', className: 'pending' },
  contacted: { text: 'Contacted', className: 'pending' },
  confirmed: { text: 'Confirmed', className: 'approved' },
  completed: { text: 'Completed', className: 'completed' },
  cancelled: { text: 'Cancelled', className: 'rejected' },
}

const PAYMENT_LABELS = {
  not_submitted: { text: 'Awaiting payment', className: 'pending' },
  not_requested: { text: 'No payment requested', className: 'pending' },
  pending: { text: 'Verification pending', className: 'pending' },
  partial: { text: 'Advance verified', className: 'approved' },
  approved: { text: 'Payment verified', className: 'approved' },
  rejected: { text: 'Payment rejected', className: 'rejected' },
  unverified: { text: 'Legacy payment unverified', className: 'pending' },
}

export function getBookingStatus(booking) {
  if (booking.status === 'pending' && booking.payment?.mode) {
    return { text: booking.payment.status === 'pending' ? 'Awaiting advance approval' : 'Awaiting advance payment', className: 'pending' }
  }
  return BOOKING_LABELS[booking.status] || BOOKING_LABELS.pending
}

export function getPaymentStatus(booking) {
  return PAYMENT_LABELS[booking.payment?.status] || PAYMENT_LABELS.unverified
}

export function verifiedTotal(booking) {
  return (booking.payment?.transfers || [])
    .filter((transfer) => transfer.status === 'approved')
    .reduce((sum, transfer) => sum + transfer.amountPaise, 0) / 100
}

export function formatDate(dateString) {
  return new Date(dateString).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
  })
}

export function formatINR(amount) {
  return (amount ?? 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

function csvCell(value) {
  const text = String(value ?? '')
  const safe = /^\s*[=+\-@]|^[\t\r\n]/.test(text) ? "'" + text : text
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function generateBookingsCSV(bookings) {
  const headers = ['Booking reference', 'Name', 'Mobile', 'Email', 'Package', 'Travel date', 'Travellers', 'Total INR', 'Verified INR', 'Balance INR', 'Booking status', 'Payment status', 'Payment mode']
  const rows = bookings.map((booking) => {
    const paid = verifiedTotal(booking)
    return [
      booking.bookingId, booking.name, booking.mobile, booking.email, booking.package.type,
      formatDate(booking.travelDate), booking.peopleCount, booking.package.price, paid,
      booking.package.price - paid, getBookingStatus(booking).text, getPaymentStatus(booking).text, booking.payment?.mode || '',
    ]
  })
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
}

export function downloadCSV(csvContent, filename) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function whatsappLink(mobile, message) {
  const digits = mobile.replace(/\D/g, '')
  const number = digits.length === 10 ? '91' + digits : digits
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`
}

export function receiptMessage(booking, transfer, balanceLink, bookingLink) {
  if (transfer) {
    const details = transfer.receipt
    return [
      booking.payment.mode === 'demo' ? 'MokshaYatra demo receipt. No money was received.' : `Namaste ${booking.name}, your payment has been verified.`,
      `Booking reference: ${booking.bookingId}`,
      ...(details?.number ? [`Receipt: ${details.number}`] : []),
      `Package: ${booking.package.type} · ${formatDate(booking.travelDate)}`,
      `${booking.payment.mode === 'demo' ? 'Sample transfer' : 'Payment received'}: ${formatINR(transfer.amountPaise / 100)}`,
      `Transaction reference: ${transfer.reference}`,
      `Balance due: ${formatINR(booking.payment.remainingAmount)}`,
      ...(['confirmed', 'completed'].includes(booking.status) ? [`Booking status: ${getBookingStatus(booking).text}`] : []),
      ...(bookingLink ? [`My Bookings: ${bookingLink}`] : []),
      ...(balanceLink ? [`Pay or check your balance: ${balanceLink}`] : []),
    ].join('\n')
  }
  const paid = verifiedTotal(booking)
  return [
    `Namaste ${booking.name}, here is your MokshaYatra payment receipt.`,
    `Booking reference: ${booking.bookingId}`,
    `Verified amount received: ${formatINR(paid)}`,
    `Outstanding balance: ${formatINR(booking.package.price - paid)}`,
    ...booking.payment.transfers.filter((transfer) => transfer.status === 'approved')
      .map((transfer) => `UPI reference ${transfer.reference}: ${formatINR(transfer.amountPaise / 100)}`),
  ].join('\n')
}

export function confirmationMessage(booking) {
  return [
    booking.payment.mode === 'demo' ? 'MokshaYatra demo booking confirmation.' : `Namaste ${booking.name}, your MokshaYatra booking is confirmed.`,
    `Booking reference: ${booking.bookingId}`,
    `Package: ${booking.package.type}`,
    `Travel date: ${formatDate(booking.travelDate)}`,
    `Travellers: ${booking.peopleCount}`,
    `Balance due: ${formatINR(booking.package.price - verifiedTotal(booking))}`,
  ].join('\n')
}
