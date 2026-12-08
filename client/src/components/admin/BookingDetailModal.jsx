import React, { useEffect, useRef, useState } from 'react'
import { getBookingStatus, getPaymentStatus, formatDate, formatINR, confirmationMessage, whatsappLink } from '../../utils/adminHelpers'
import ReceiptActions from './ReceiptActions'
import TripPlanEditor from './TripPlanEditor'

const NEXT_STATUSES = {
  pending: [['contacted', 'Mark contacted'], ['confirmed', 'Confirm availability'], ['cancelled', 'Cancel booking']],
  contacted: [['confirmed', 'Confirm availability'], ['cancelled', 'Cancel booking']],
  confirmed: [['completed', 'Mark travel completed']],
}

export default function BookingDetailModal({ booking, busy, error, onClose, onReview, onBookingStatus, onTripSave, onDelete }) {
  const ref = useRef(null)
  const [receiptSelection, setReceiptSelection] = useState(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const transfers = booking.payment.transfers || []
  const pending = transfers.find((transfer) => transfer.status === 'pending')
  const approved = transfers.filter((transfer) => transfer.status === 'approved')
  const receipt = approved.find((transfer) => transfer._id === receiptSelection) || approved.at(-1)
  useEffect(() => { if (booking.payment.paidAmount > 0) setReceiptSelection(null) }, [booking.payment.paidAmount])

  return (
    <dialog ref={ref} className="admin-booking-dialog" aria-labelledby="admin-booking-title" onCancel={(event) => {
      event.preventDefault()
      if (!busy) onClose()
    }}>
      <div className="modal-header">
        <h2 id="admin-booking-title">Booking details</h2>
        <button type="button" className="modal-btn btn-secondary" onClick={onClose} disabled={busy}>Close</button>
      </div>
      <div className="modal-body">
        {booking.customerArchivedAt && <p>Removed from My Trips by the customer on {formatDate(booking.customerArchivedAt)}.</p>}
        {error && <p className="admin-error" role="alert">{error}</p>}
        <dl className="admin-booking-summary">
          <dt>Reference</dt><dd>{booking.bookingId}</dd>
          <dt>Customer</dt><dd>{booking.name} · {booking.mobile} · {booking.email}</dd>
          <dt>Package</dt><dd>{booking.package.type} · {booking.peopleCount} traveller(s) · {formatDate(booking.travelDate)}</dd>
          <dt>Booking status</dt><dd>{getBookingStatus(booking).text}</dd>
          <dt>Payment status</dt><dd>{getPaymentStatus(booking).text}</dd>
          <dt>Total</dt><dd>{formatINR(booking.package.price)}</dd>
          <dt>Verified</dt><dd>{formatINR(booking.payment.paidAmount)}</dd>
          <dt>Outstanding</dt><dd>{formatINR(booking.payment.remainingAmount)}</dd>
          {booking.payment.mode === 'demo' && <><dt>Payment mode</dt><dd>Demo · no real funds</dd></>}
          {booking.payment.legacyReportedAmount > 0 && <><dt>Legacy reported amount</dt><dd>{formatINR(booking.payment.legacyReportedAmount)} · requires reconciliation</dd></>}
        </dl>
        {transfers.length > 0 && (
          <section className="admin-transfer-list" aria-label="Payment transfers">
            <h3>Payment transfers</h3>
            {transfers.map((transfer) => (
              <div key={transfer._id}>
                <strong>{transfer.reference}</strong> · {transfer.method === 'bank' ? 'Bank transfer' : 'UPI'} · {formatINR(transfer.amountPaise / 100)} · {transfer.status}
                {transfer.status === 'approved' && approved.length > 1 && <button type="button" className="modal-btn btn-secondary"
                  onClick={() => setReceiptSelection(transfer._id)}>View receipt</button>}
                {transfer.reason && <p>{transfer.reason}</p>}
              </div>
            ))}
          </section>
        )}
        {pending && (
          <section className="admin-transfer-list" aria-label="Review payment">
            <p>{booking.payment.mode === 'demo' ? 'Approve this simulated transfer to preview the receipt.' : 'Match the transaction reference and amount against the credit in your account before approving.'}</p>
            <form onSubmit={(event) => {
              event.preventDefault()
              onReview(pending._id, { decision: 'approved' })
            }}>
              <label><input type="checkbox" required /> {booking.payment.mode === 'demo' ? 'I reviewed the demo amount and reference.' : 'I verified the credited amount and transaction reference.'}</label>
              <button className="modal-btn btn-primary" disabled={busy}>Approve payment</button>
            </form>
            <form onSubmit={(event) => {
              event.preventDefault()
              const reason = new FormData(event.currentTarget).get('reason')
              onReview(pending._id, { decision: 'rejected', reason })
            }}>
              <label>Rejection reason<input name="reason" required maxLength={300} /></label>
              <button className="modal-btn btn-danger" disabled={busy}>Reject payment</button>
            </form>
          </section>
        )}
        {receipt && <ReceiptActions key={receipt._id} booking={booking} transfer={receipt} />}
        {booking.service !== 'tourism' && <TripPlanEditor key={booking.bookingId} booking={booking} busy={busy} onSave={onTripSave} />}
        <div className="admin-booking-actions">
          {(NEXT_STATUSES[booking.status] || []).map(([status, label]) => (
            <button key={status} type="button" className="modal-btn btn-secondary" disabled={busy ||
              (status === 'confirmed' && booking.payment.mode && booking.payment.paidAmount === 0) ||
              (status === 'cancelled' && (pending || booking.payment.paidAmount > 0 || booking.payment.legacyReportedAmount > 0))}
              onClick={() => onBookingStatus(status)}>{label}</button>
          ))}
          {['confirmed', 'completed'].includes(booking.status) && <a className="modal-btn btn-secondary" target="_blank" rel="noopener noreferrer"
            href={whatsappLink(booking.mobile, confirmationMessage(booking))}>Open WhatsApp confirmation</a>}
          {booking.service !== 'tourism' && <button type="button" className="modal-btn btn-danger" disabled={busy} onClick={() => onDelete(booking)}>Delete booking</button>}
        </div>
      </div>
    </dialog>
  )
}
