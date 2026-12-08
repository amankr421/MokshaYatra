import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatDate, formatINR } from '../utils/adminHelpers'
import { answerQuote, myTours } from './api'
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

export default function MyTours({ token, bookingRevision, logout, tour }) {
  const [data, setData] = useState(null)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [filter, setFilter] = useState('')

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    myTours(token, page, controller.signal, tour, filter).then((result) => { if (!controller.signal.aborted) setData(result) })
      .catch((e) => {
        if (controller.signal.aborted) return
        if (e.response?.status === 401) logout()
        else setError('Could not load your tourism enquiries. Try refreshing.')
      })
    return () => controller.abort()
    // The session callback is only used when authentication expires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, page, revision, bookingRevision, tour, filter])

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
      <h2 id="my-tours-heading">Travel requests</h2>
      <div className="tour-actions">
        <Link className="traveller-button traveller-button-secondary" to="/travel-packages">Browse travel packages</Link>
        <button className="traveller-button traveller-button-secondary" type="button" onClick={refresh}>Refresh</button>
      </div>
    </div>
    {!tour && <div className="journey-filters"><label>Request status<select value={filter}
      onChange={(event) => { setPage(1); setData(null); setError(''); setFilter(event.target.value) }}>
      <option value="">All requests</option><option value="review">Awaiting review</option><option value="quote">Quotation received</option>
      <option value="accepted">Accepted</option><option value="linked">Linked to a trip</option><option value="expired">Expired quotations</option><option value="closed">Declined or cancelled</option>
    </select></label></div>}
    {error && <p className="tour-error" role="alert">{error}</p>}
    {tour && <Link to="/dashboard#my-tours">Show all tourism enquiries</Link>}
    {notice && <p className="tour-success" role="status">{notice}</p>}
    {!data && !error && <p role="status">Loading tourism enquiries…</p>}
    {data?.data.length === 0 && <p>{tour ? 'This tourism enquiry is unavailable.' : 'Your tour enquiries and quotes will appear here.'}</p>}
    {data?.data.map((entry) => <details key={entry.reference} className="enquiry-thread tour-request-card journey-request" open={tour ? true : undefined}>
      <summary><span><strong>{entry.packageTitle}</strong><small>{entry.quote?.travelDate ? formatDate(entry.quote.travelDate) : entry.preferences.planner?.dateFlexible ? 'Flexible dates' : formatDate(entry.preferences.date)} · {entry.reference}</small></span>
        <span className="journey-status" data-tone={['confirmed', 'completed'].includes(entry.status) ? 'good' : 'waiting'}>
          {entry.status === 'quoted' ? (entry.quote?.validUntil < today ? 'Expired' : 'Quotation received') : tourStatuses[entry.status]}
        </span></summary>
      <div className="enquiry-thread-body">
        {entry.booking && <p><Link className="traveller-button" to={`/dashboard/bookings/${encodeURIComponent(entry.booking.id)}`}>Open linked booking</Link></p>}
        <p>{entry.preferences.adults} adults · {entry.preferences.children} children · {entry.preferences.duration} days</p>
        <p>Pickup: {entry.preferences.pickup} · Drop: {entry.preferences.drop}</p>
        {entry.packageId === 'buddhist-spiritual-journey' ? <p>This itinerary is archived. Your quotation and booking records remain available here.</p>
          : <Link className="tour-arrow" to={packagePath(entry.packageId)}>Package itinerary</Link>}
        {entry.quote && <QuoteSummary quote={entry.quote} />}
        {entry.status === 'quoted' && (entry.quote.validUntil >= today ? <div className="tour-actions">
          <button type="button" className="tour-button" disabled={busy} onClick={() => decide(entry, 'accepted')}>Accept quotation</button>
          <button type="button" className="tour-button tour-button-outline" disabled={busy} onClick={() => decide(entry, 'declined')}>Decline</button>
        </div> : <p>This quotation has expired. Ask for an updated quote.</p>)}
      </div>
    </details>)}
    {data && (page > 1 || page * data.limit < data.total) && <nav className="enquiry-pagination" aria-label="Tourism enquiry pages">
      <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page}</span><button type="button" disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </section>
}
