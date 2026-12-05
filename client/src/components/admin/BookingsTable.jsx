import React from 'react'
import { getBookingStatus, getPaymentStatus, formatDate, formatINR } from '../../utils/adminHelpers'

const trashDate = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
})

export default function BookingsTable({ bookings, onView, onDelete, onRestore, busy }) {
  const inTrash = Boolean(onRestore)
  if (!bookings.length) return <p className="admin-inset">{inTrash ? 'No deleted bookings found.' : 'No bookings match these filters.'}</p>
  return (
    <div className="table-wrapper">
      <table>
        <thead><tr><th>Reference</th><th>Customer</th><th>Package / date</th><th>Verified</th><th>Payment</th><th>Booking</th>
          {inTrash && <><th>Deleted (IST)</th><th>Expires (IST)</th></>}
          <th className="admin-booking-actions-cell">Actions</th></tr></thead>
        <tbody>
          {bookings.map((booking) => {
            const status = getBookingStatus(booking)
            const payment = getPaymentStatus(booking)
            return (
              <tr key={booking.bookingId}>
                <td><span className="booking-id">{booking.bookingId}</span></td>
                <td>{booking.name}<br />{booking.mobile}</td>
                <td>{booking.package.type}<br />{formatDate(booking.travelDate)}</td>
                <td>
                  {formatINR(booking.payment.paidAmount)}
                  {booking.payment.mode === 'demo' && <span className="admin-demo-amount">Demo</span>}
                </td>
                <td><span className={`status-badge status-${payment.className}`}>{payment.text}</span></td>
                <td><span className={`status-badge status-${status.className}`}>{status.text}</span></td>
                {inTrash && <><td>{trashDate.format(new Date(booking.deletedAt))}</td><td>{trashDate.format(new Date(booking.purgeAt))}</td></>}
                <td className="admin-booking-actions-cell"><div className="admin-booking-row-actions">
                  {inTrash ? <button type="button" className="action-btn btn-view" aria-label={`Restore booking ${booking.bookingId}`}
                    disabled={busy} onClick={() => onRestore(booking)}>Restore</button> : <>
                    <button type="button" className="action-btn btn-view" aria-label={`View booking ${booking.bookingId}`}
                      disabled={busy} onClick={() => onView(booking)}>View</button>
                    {onDelete && <button type="button" className="action-btn btn-delete-booking" aria-label={`Delete booking ${booking.bookingId}`}
                      disabled={busy} onClick={() => onDelete(booking)}>Delete</button>}
                  </>}
                </div></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
