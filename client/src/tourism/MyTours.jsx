import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatDate, formatINR } from '../utils/adminHelpers'
import { answerQuote, myTourBookings, myTours } from './api'
import { packagePath, tourStatuses } from './catalog'
import '../styles/tourism.css'

export function QuoteSummary({ quote }) {
  return <div className="tour-prose">
    <dl className="tour-facts">
      {quote.items.map((item, index) => <div key={index}><dt>{item.label}</dt><dd>{formatINR(item.amountPaise / 100)}</dd></div>)}
      <div><dt>Total</dt><dd><strong>{formatINR(quote.totalPaise / 100)}</strong></dd></div>
      <div><dt>Valid through</dt><dd>{formatDate(quote.validUntil)}</dd></div>
      {quote.travelDate && <div><dt>Travel date offered</dt><dd>{formatDate(quote.travelDate)}</dd></div>}
    </dl>
    <h4>Proposed journey and confirmed arrangements</h4><p className="tour-preserve-lines">{quote.journey}</p>
    {quote.inclusions && <><h4>Included</h4><p className="tour-preserve-lines">{quote.inclusions}</p></>}
    {quote.exclusions && <><h4>Excluded</h4><p className="tour-preserve-lines">{quote.exclusions}</p></>}
    <h4>Terms</h4><p className="tour-preserve-lines">{quote.terms}</p>
  </div>
}

export function tourBookingState(booking) {
  if (booking.checkout) {
    if (booking.status === 'completed') return 'Trip Completed'
    if (booking.status === 'cancelled') return 'Cancelled'
    if (booking.payment.status === 'pending') return 'Payment Verification Pending'
    if (booking.checkout.expired || booking.payment.status === 'rejected') return 'Needs Attention'
    if (booking.status === 'confirmed') return booking.payment.remainingAmount > 0 ? 'Confirmed · Balance Due' : 'Confirmed · Fully Paid'
    return 'Awaiting Payment'
  }
  if (['confirmed', 'completed', 'cancelled'].includes(booking.status)) return tourStatuses[booking.status]
  if (booking.payment.status === 'pending') return 'Payment submitted · awaiting verification'
  if (booking.tourismStage === 'requested') return 'Awaiting availability review'
  if (booking.tourismStage === 'available') return 'Availability approved · waiting for payment instructions'
  if (booking.tourismStage === 'offer_pending') return 'Revised price · review and accept'
  if (booking.tourismStage === 'rejected') return 'Request unavailable · ask about a different itinerary'
  if (booking.payment.status === 'rejected') return 'Payment declined · review the reason'
  return 'Payment requested'
}

export function MyTourBookings({ token, bookingRevision, logout }) {
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!token) return
    const abort = new AbortController()
    myTourBookings(page, token, abort.signal).then((result) => { if (!abort.signal.aborted) setData(result) })
      .catch((err) => {
        if (abort.signal.aborted) return
        if (err.response?.status === 401) logout()
        else setError('Could not load your tourism bookings.')
      })
    return () => abort.abort()
  }, [page, token, bookingRevision, retry])
  return <section className="traveller-card my-enquiries" id="my-tour-bookings">
    <div className="enquiries-heading"><h2>My Tourism Bookings</h2><Link to="/travel-packages" className="tour-button tour-button-outline">Browse packages</Link></div>
    {error && <p role="alert">{error} <button type="button" onClick={() => { setError(''); setRetry((n) => n + 1) }}>Retry</button></p>}
    {!data && !error && <p role="status">Loading tourism bookings…</p>}
    {data?.data.length === 0 && <p>Your standard booking requests and converted quotations will appear here.</p>}
    <ul className="hybrid-records">{data?.data.map((item) => <li key={item.bookingId}>
      <div><strong>{item.package.type}</strong><p>{formatDate(item.travelDate)} · {item.peopleCount} travellers · {tourBookingState(item)}</p></div>
      <Link className="tour-button tour-button-outline" to={'/dashboard/bookings/' + encodeURIComponent(item.bookingId)}>View booking</Link>
    </li>)}</ul>
    {data && (page > 1 || page * data.limit < data.total) && <nav className="enquiry-pagination" aria-label="Tourism booking pages">
      <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span>
      <button type="button" disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>Next</button></nav>}
  </section>
}

export default function MyTours({ token, openPayment, bookingRevision, logout, tour }) {
  const [data, setData] = useState(null)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    myTours(token, page, controller.signal, tour).then((result) => { if (!controller.signal.aborted) setData(result) })
      .catch((e) => {
        if (controller.signal.aborted) return
        if (e.response?.status === 401) logout()
        else setError('Could not load your tourism enquiries. Try refreshing.')
      })
    return () => controller.abort()
    // The session callback is only used when authentication expires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, page, revision, bookingRevision, tour])

  function refresh() {
    setError(''); setRevision((n) => n + 1)
  }

  async function decide(entry, decision) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await answerQuote(entry.reference, decision, entry.quote.revision, token)
      setNotice(decision === 'accepted' ? 'Quotation accepted. The team will confirm arrangements before opening payment.' : 'Quotation declined.')
      refresh()
    } catch (e) { setError(e.response?.data?.message || 'Could not save your response.') }
    finally { setBusy(false) }
  }

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  return <section className="traveller-card my-enquiries" id="my-tours" aria-labelledby="my-tours-heading">
    <div className="enquiries-heading">
      <h2 id="my-tours-heading">My Travel Enquiries & Quotations</h2>
      <div className="tour-actions">
        <Link className="traveller-button traveller-button-secondary" to="/travel-packages">Browse travel packages</Link>
        <button className="traveller-button traveller-button-secondary" type="button" onClick={refresh}>Refresh</button>
      </div>
    </div>
    {error && <p className="tour-error" role="alert">{error}</p>}
    {tour && <Link to="/dashboard#my-tours">Show all tourism enquiries</Link>}
    {notice && <p className="tour-success" role="status">{notice}</p>}
    {!data && !error && <p role="status">Loading tourism enquiries…</p>}
    {data?.data.length === 0 && <p>{tour ? 'This tourism enquiry is unavailable.' : 'Your tour enquiries and quotes will appear here.'}</p>}
    {data?.data.map((entry) => <details key={entry.reference} className="enquiry-thread tour-request-card" open={tour ? true : undefined}>
      <summary><strong>{entry.packageTitle}</strong> · {entry.quote?.travelDate ? formatDate(entry.quote.travelDate) : entry.preferences.planner?.dateFlexible ? 'Flexible dates' : formatDate(entry.preferences.date)} · {tourStatuses[entry.status]}
        <small className="tour-source">{entry.reference}</small></summary>
      <div className="enquiry-thread-body">
        <p>{entry.preferences.adults} adults · {entry.preferences.children} children · {entry.preferences.duration} days</p>
        <p>Pickup: {entry.preferences.pickup} · Drop: {entry.preferences.drop}</p>
        {entry.packageId === 'buddhist-spiritual-journey' ? <p>This itinerary is archived. Your quotation and booking records remain available here.</p>
          : <Link className="tour-arrow" to={packagePath(entry.packageId)}>Package itinerary</Link>}
        {entry.quote && <QuoteSummary quote={entry.quote} />}
        {entry.status === 'quoted' && (entry.quote.validUntil >= today ? <div className="tour-actions">
          <button type="button" className="tour-button" disabled={busy} onClick={() => decide(entry, 'accepted')}>Accept quotation</button>
          <button type="button" className="tour-button tour-button-outline" disabled={busy} onClick={() => decide(entry, 'declined')}>Decline</button>
        </div> : <p>This quotation has expired. Ask for an updated quote.</p>)}
        {entry.booking && <div className="tour-actions">
          <Link className="tour-button tour-button-outline" to={`/dashboard/bookings/${encodeURIComponent(entry.booking.id)}`}>View booking & receipts</Link>
          {['payment_pending', 'payment_verification', 'confirmed', 'completed'].includes(entry.status) && <button className="tour-button" type="button"
            onClick={() => openPayment(entry.booking.id)}>Payment details</button>}
        </div>}
      </div>
    </details>)}
    {data && (page > 1 || page * data.limit < data.total) && <nav className="enquiry-pagination" aria-label="Tourism enquiry pages">
      <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page}</span><button type="button" disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </section>
}
