import React, { useEffect, useState } from 'react'
import { fetchPaymentAccess, fetchPaymentReceipt } from '../../services/api'
import { receiptMessage, whatsappLink } from '../../utils/adminHelpers'
import { paymentPageUrl } from '../../utils/paymentLinks'

const receiptOrigin = 'https://mokshayatra.pages.dev'

export default function ReceiptActions({ booking, transfer }) {
  const [receipt, setReceipt] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [balanceLink, setBalanceLink] = useState('')
  const onLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  const { bookingId, payment } = booking
  const { _id: id } = transfer
  const filename = `${transfer.receipt?.number || `MYR-${id.toUpperCase()}`}.pdf`

  useEffect(() => {
    let active = true
    let objectUrl
    fetchPaymentReceipt(bookingId, id).then((blob) => {
      if (!active) return
      objectUrl = URL.createObjectURL(blob)
      setReceipt({ blob, url: objectUrl })
    }).catch(() => { if (active) setError('Could not prepare the PDF receipt.') })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [bookingId, id, retry])

  useEffect(() => {
    let active = true
    if (!onLocalhost && payment.mode && payment.remainingAmount > 0) {
      fetchPaymentAccess(bookingId).then(({ access }) => {
        if (active) setBalanceLink(new URL(paymentPageUrl(bookingId, access), receiptOrigin).href)
      }).catch(() => {})
    }
    return () => { active = false }
  }, [bookingId, onLocalhost, payment.mode, payment.remainingAmount])

  const file = receipt ? new File([receipt.blob], filename, { type: 'application/pdf' }) : null
  const bookingLink = new URL(`/dashboard/bookings/${encodeURIComponent(bookingId)}`, receiptOrigin).href
  const message = receiptMessage(booking, transfer, balanceLink, bookingLink)
  const shareable = file && navigator.share && navigator.canShare?.({ files: [file] })

  return (
    <section className="admin-receipt-panel" aria-label="Payment receipt">
      <div><h3>Payment receipt</h3><p>{transfer.reference} · {receipt ? 'PDF ready' : error ? 'PDF unavailable' : 'Preparing PDF…'}</p></div>
      {error && <p role="alert" className="admin-error">{error}</p>}
      <div className="admin-booking-actions">
        {!receipt && error && <button type="button" className="modal-btn btn-secondary" onClick={() => { setError(''); setRetry((count) => count + 1) }}>Retry PDF</button>}
        {receipt && <a className="modal-btn btn-primary" href={receipt.url} download={filename}>Download PDF</a>}
        {shareable && <button className="modal-btn btn-secondary" type="button" onClick={() => {
          navigator.share({ files: [file], text: message }).catch((err) => {
            if (err.name !== 'AbortError') setError('Sharing failed. Download and attach the PDF in WhatsApp.')
          })
        }}>Share PDF</button>}
        <a className="modal-btn btn-secondary" target="_blank" rel="noopener noreferrer" href={whatsappLink(booking.mobile, message)}>Open WhatsApp draft</a>
      </div>
      <p>Attach the PDF in WhatsApp, or use Share PDF when available.</p>
    </section>
  )
}
