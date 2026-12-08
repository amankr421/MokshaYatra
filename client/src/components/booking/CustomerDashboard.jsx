import React, { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useBooking } from '../../context/BookingContext'
import { useAuth } from '../../context/AuthContext'
import SiteImage from '../common/SiteImage'
import { fetchMyBooking, downloadMyConfirmation, downloadMyReceipt, cancelMyBookingRequest, deleteMyBooking, requestMyBookingCancellation } from '../../services/api'
import { formatDate, formatINR } from '../../utils/adminHelpers'
import { PhotoAttribution, TourPhoto } from '../../tourism/visuals'

export const dashboardPages = [
  ['overview', 'Overview', 'fa-compass'],
  ['trips', 'My Trips', 'fa-suitcase'],
  ['payments', 'Payments & Receipts', 'fa-wallet'],
  ['requests', 'Requests & Quotations', 'fa-file-alt'],
  ['support', 'Help & Support', 'fa-headset'],
  ['profile', 'My Profile', 'fa-user-circle'],
]

export const dashboardLink = (view, extra = {}) => '/dashboard' + (view === 'overview' ? '' : '?' + new URLSearchParams({ view, ...extra }))
export const tripLink = (bookingId, section) => '/dashboard/bookings/' + encodeURIComponent(bookingId) + (section ? '?section=' + section : '')
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
export const indiaDateKey = (time) => dayFormatter.format(time)
export const remaining = (booking) => Math.max(0, booking.payment.remainingAmount || 0)
export const closed = (booking) => !!booking.customerArchivedAt || booking.status === 'cancelled' || booking.tourismStage === 'rejected' || !!booking.checkout?.expired
export function canPay(booking, config) {
  return !closed(booking) && booking.payment.mode && remaining(booking) > 0 && booking.payment.status !== 'pending' && !booking.actions?.underVerification &&
    config?.paymentMode === booking.payment.mode && !!config.paymentMethods?.length
}
export const paymentAction = (booking) => booking.payment.paidAmount > 0 ? 'Pay balance' : 'Continue payment'
export const hasConfirmation = (booking) => booking.payment.confirmation ??
  (['confirmed', 'completed'].includes(booking.status) && booking.payment.transfers?.some((transfer) => transfer.status === 'approved'))
export function tripStatus(booking) {
  if (booking.status === 'cancelled') return ['Cancelled', 'closed']
  if (booking.status === 'completed') return ['Completed', 'done']
  if (booking.tourismStage === 'rejected') return ['Unavailable', 'closed']
  if (booking.checkout?.expired) return ['Payment hold expired', 'closed']
  if (booking.payment.status === 'pending' || booking.actions?.underVerification) return [
    booking.status === 'confirmed' ? 'Confirmed · verification pending' : 'Verification pending', 'waiting']
  if (booking.status === 'confirmed') return ['Confirmed', 'good']
  if (booking.payment.status === 'rejected') return ['Payment needs attention', 'waiting']
  if (booking.tourismStage === 'offer_pending') return ['Revised quote received', 'waiting']
  if (booking.payment.mode) return ['Awaiting payment', 'waiting']
  return [booking.tourismStage === 'available' ? 'Availability approved' : 'Awaiting review', 'waiting']
}

export function isUpcoming(booking, today) {
  return !closed(booking) && booking.status !== 'completed' && indiaDateKey(new Date(booking.travelDate)) >= today
}

export function bookingSummary(trips, today) {
  return {
    upcoming: trips.filter((booking) => isUpcoming(booking, today)).length,
    awaiting: trips.filter((booking) => !closed(booking) && booking.status !== 'confirmed' && booking.status !== 'completed' &&
      booking.payment.mode && booking.payment.status !== 'pending' && remaining(booking) > 0).length,
    confirmed: trips.filter((booking) => booking.status === 'confirmed').length,
    outstanding: trips.filter((booking) => !closed(booking) && booking.payment.mode)
      .reduce((sum, booking) => sum + Math.round(remaining(booking) * 100), 0) / 100,
    completed: trips.filter((booking) => booking.status === 'completed').length,
  }
}

export function Icon({ name }) {
  return <i className={'fas ' + name} aria-hidden="true" />
}

export function Status({ booking }) {
  const [label, tone] = tripStatus(booking)
  return <span className="journey-status" data-tone={tone}>{label}</span>
}

export function tripTitle(booking) {
  return booking.service === 'tourism' ? booking.package.type : booking.package.type + ' Pind Daan'
}

export function tripDate(booking) {
  const duration = booking.tourismPricing?.duration || booking.duration || (booking.trip?.dayTwo ? 2 : booking.trip?.dayOne ? 1 : null)
  const start = formatDate(booking.travelDate)
  const end = duration > 1 ? formatDate(Date.parse(booking.travelDate) + (duration - 1) * 86400000) : ''
  return start + (end ? ' – ' + end : '') + (duration ? ' · ' + duration + (duration === 1 ? ' day' : ' days') : '')
}

export function TripImage({ booking, catalog, banner = false }) {
  const pack = catalog.packages.find((item) => item.id === (booking.packageId || booking.tourismPricing?.packageId) || item.title === booking.package.type)
  const id = pack?.image || (booking.service === 'tourism' && /bodh/i.test(booking.package.type) ? 'mahabodhi-temple' : 'vishnupad-temple')
  const photos = catalog.destinations.find((item) => item.id === id)?.photos || []
  const bodhBanner = banner && ['great-buddha-statue', 'mahabodhi-temple'].includes(id)
  const photo = banner ? photos.find((item) => item.width >= item.height * 1.4) || photos[0] : photos[0]
  return <div className={banner ? 'journey-banner-photo' : 'journey-thumb'}>
    {bodhBanner ? <SiteImage src="/assets/images/mahabodhi.png" imageKey="trip-cover.jpg" alt="Mahabodhi Temple in Bodh Gaya" loading="eager" />
      : photo ? <><TourPhoto photo={photo} alt={banner ? photo.caption : ''} priority={banner} sizes={banner ? '(max-width: 768px) 100vw, 1080px' : '240px'} /><PhotoAttribution photo={photo} /></>
      : <SiteImage src="/assets/images/temple.jpeg" imageKey="dashboard-cover.jpg" alt="" loading={banner ? 'eager' : 'lazy'} />}
  </div>
}

export function DashboardNavigation({ view }) {
  return <aside className="journey-sidebar">
    <div className="journey-sidebar-title"><Icon name="fa-suitcase" /> My account</div>
    <nav aria-label="Customer dashboard">
      {dashboardPages.map(([id, label, icon]) => <Link key={id} to={dashboardLink(id)} aria-current={id === view ? 'page' : undefined}>
        <Icon name={icon} /> <span>{label}</span>
      </Link>)}
    </nav>
  </aside>
}

export function DashboardState({ loading, title, message, onRetry }) {
  if (loading) return <div className="journey-skeleton" role="status" aria-label={title || 'Loading your dashboard'}><span /><span /><span /></div>
  return <div className="journey-empty" role={onRetry ? 'alert' : undefined}>
    <Icon name={onRetry ? 'fa-exclamation-circle' : 'fa-suitcase'} />
    <h2>{title}</h2>
    {message && <p>{message}</p>}
    {onRetry && <button className="traveller-button traveller-button-secondary" type="button" onClick={onRetry}>Try again</button>}
  </div>
}

function bookAgainLink(booking) {
  if (booking.service !== 'tourism') return '/book?' + new URLSearchParams({ package: booking.package.type })
  const id = booking.tourismPricing?.packageId || booking.packageId
  if (!id) return '/travel-packages'
  return '/travel-packages/' + encodeURIComponent(id) + (booking.package.type.startsWith('Custom trip') ? '#request-quote' : '#book-tour')
}

const closeActions = {
  delete: { title: 'Delete Booking', description: 'This removes the booking from My Trips, closes its payment link, and releases any reserved capacity. If you already sent money, keep the booking and contact support.' },
  cancel: { title: 'Cancel request', description: 'Your trip request will be closed and will appear as cancelled in My Trips.' },
  requestCancellation: { title: 'Request cancellation', description: 'The MokshaYatra team will review your request and explain any applicable charges or refund arrangements.' },
}

export function BookingActions({ booking, onClosed }) {
  const { getToken, logout } = useAuth()
  const { bookingClosed } = useBooking()
  const navigate = useNavigate()
  const dialog = useRef(null)
  const keep = useRef(null)
  const id = useId()
  const [action, setAction] = useState(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const settings = action && closeActions[action]
  const enabled = Object.keys(closeActions).filter((key) => booking.actions?.[key] &&
    (key !== 'requestCancellation' || !booking.cancellationThread))

  useEffect(() => {
    if (!action) return
    const element = dialog.current
    element.showModal()
    keep.current?.focus()
    return () => element.close()
  }, [action])

  async function confirm(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const bookingId = booking.bookingId
    const token = getToken()
    try {
      if (action === 'requestCancellation') {
        const { thread } = await requestMyBookingCancellation(bookingId, reason, token)
        setAction(null)
        navigate(dashboardLink('support', { thread }))
      } else {
        if (action === 'delete') await deleteMyBooking(bookingId, token)
        else await cancelMyBookingRequest(bookingId, token)
        setAction(null)
        onClosed?.(bookingId, action)
        bookingClosed(bookingId)
      }
    } catch (err) {
      if (err.response?.status === 401) logout()
      else setError(err.response?.data?.message || 'Could not update this booking. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    {enabled.map((key) => <button key={key} type="button" className="traveller-button traveller-button-secondary"
      onClick={() => { setError(''); setReason(''); setAction(key) }}>{closeActions[key].title}</button>)}
    {booking.checkout?.expired && booking.status !== 'cancelled' && <Link className="journey-text-link" to={bookAgainLink(booking)}>Book again</Link>}
    {booking.actions?.underVerification && !closed(booking) && <Link className="journey-text-link" to={dashboardLink('support', { booking: booking.bookingId })}>Contact support</Link>}
    {booking.cancellationThread && <Link className="journey-text-link" to={dashboardLink('support', { thread: booking.cancellationThread })}>View cancellation request</Link>}
    {settings && <dialog ref={dialog} className="journey-close-dialog" aria-labelledby={id + '-title'} aria-describedby={id + '-description'}
      onCancel={(event) => { event.preventDefault(); if (!busy) setAction(null) }}>
      <form onSubmit={confirm}>
        <h2 id={id + '-title'}>{settings.title}</h2>
        <p className="journey-reference">{booking.bookingId}</p>
        <p id={id + '-description'}>{settings.description}</p>
        {action === 'requestCancellation' && <><p><Link to="/booking-policy" target="_blank" rel="noreferrer">Read the cancellation policy</Link></p>
          <label>Note for the team (optional)<textarea rows={3} maxLength={1200} value={reason} onChange={(event) => setReason(event.target.value)} /></label></>}
        {error && <p role="alert">{error}</p>}
        <div className="traveller-actions">
          <button ref={keep} className="traveller-button traveller-button-secondary" type="button" disabled={busy} onClick={() => setAction(null)}>Keep booking</button>
          <button className="traveller-button" type="submit" disabled={busy}>
            {busy ? 'Working…' : action === 'requestCancellation' ? 'Send request' : settings.title}
          </button>
        </div>
      </form>
    </dialog>}
  </>
}

export function TripCard({ booking, catalog, compact, onClosed }) {
  const { config, openPayment } = useBooking()
  const payable = canPay(booking, config)
  const transfers = booking.payment.receiptCount > 0
  return <article className="journey-trip-card">
    <TripImage booking={booking} catalog={catalog} />
    <div className="journey-trip-copy">
      <div className="journey-trip-head"><span className="journey-type">{booking.service === 'tourism' ? 'Tourism' : 'Pind Daan'}</span><Status booking={booking} /></div>
      <h3><Link to={tripLink(booking.bookingId)}>{tripTitle(booking)}</Link></h3>
      <p className="journey-meta"><Icon name="fa-calendar-alt" /> {tripDate(booking)} <span><Icon name="fa-user-friends" /> {booking.peopleCount} {booking.peopleCount === 1 ? 'traveller' : 'travellers'}</span></p>
      {!compact && <p className="journey-reference">{booking.bookingId}</p>}
      <dl className="journey-card-amounts">
        <div><dt>Total</dt><dd>{formatINR(booking.package.price)}</dd></div>
        {booking.payment.paidAmount > 0 && <div><dt>Verified paid</dt><dd>{formatINR(booking.payment.paidAmount)}</dd></div>}
        {!closed(booking) && booking.payment.mode && remaining(booking) > 0 && <div><dt>Balance</dt><dd>{formatINR(remaining(booking))}</dd></div>}
      </dl>
      <div className="traveller-actions">
        {payable && <button className="traveller-button" type="button" onClick={() => openPayment(booking.bookingId)}>{paymentAction(booking)}</button>}
        <Link className={'traveller-button' + (payable ? ' traveller-button-secondary' : '')} to={tripLink(booking.bookingId, booking.payment.status === 'pending' ? 'payment' : undefined)}>
          {booking.payment.status === 'pending' ? 'Track payment' : 'View trip'}
        </Link>
        {!compact && (transfers || hasConfirmation(booking)) && <Link className="journey-text-link" to={tripLink(booking.bookingId, 'documents')}>{transfers ? 'View receipts' : 'Booking documents'}</Link>}
        {!compact && <BookingActions booking={booking} onClosed={onClosed} />}
      </div>
    </div>
  </article>
}

export function PaymentSummary({ booking }) {
  const { config, openPayment } = useBooking()
  const { payment, package: tripPackage } = booking
  const total = tripPackage.price
  const pending = payment.transfers ? payment.transfers.filter((transfer) => transfer.status === 'pending').reduce((sum, transfer) => sum + transfer.amountPaise, 0) / 100 : payment.pendingAmount
  const balance = remaining(booking)
  return <section className="journey-payment traveller-card">
    <h2>Payment summary</h2>
    <dl className="journey-payment-amounts">
      <div><dt>Booking total</dt><dd>{formatINR(total)}</dd></div>
      <div><dt>Verified paid</dt><dd>{formatINR(payment.paidAmount)}</dd></div>
      <div><dt>Pending verification</dt><dd>{formatINR(pending)}</dd></div>
      <div><dt>{closed(booking) ? 'Unpaid amount' : 'Balance remaining'}</dt><dd>{formatINR(balance)}</dd></div>
    </dl>
    <progress aria-label="Verified payment progress" max={Math.max(total, 1)} value={Math.min(Math.max(payment.paidAmount || 0, 0), total)} />
    {booking.checkout?.balanceDeadline && balance > 0 && !closed(booking) && <p>Balance due by <strong>{formatDate(booking.checkout.balanceDeadline)}</strong> (India time)</p>}
    {payment.status === 'pending' && <p role="status">Your transfer is awaiting verification.</p>}
    {payment.status === 'unverified' && <p>Older payment records may need confirmation from support.</p>}
    {payment.mode === 'demo' && <p>Demo booking</p>}
    {booking.checkout?.expired && <p>Your payment hold expired. Contact support if you already transferred money.</p>}
    {canPay(booking, config) && <button className="traveller-button" type="button" onClick={() => openPayment(booking.bookingId)}>{paymentAction(booking)}</button>}
  </section>
}

export function BookingDocuments({ booking, token, showHistory = true }) {
  const [downloading, setDownloading] = useState(null)
  const [error, setError] = useState('')
  async function download(transfer) {
    setError('')
    setDownloading(transfer?.id || 'confirmation')
    try {
      const pdf = transfer ? await downloadMyReceipt(booking.bookingId, transfer.id, token) : await downloadMyConfirmation(booking.bookingId, token)
      const url = URL.createObjectURL(pdf)
      const link = document.createElement('a')
      link.href = url
      link.download = (transfer ? transfer.receiptNumber || 'MokshaYatra-receipt' : booking.bookingId + '-confirmation') + '.pdf'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setError('Could not download this document. Please try again.')
    } finally {
      setDownloading(null)
    }
  }
  const transfers = booking.payment.transfers || []
  return <div className="journey-documents">
    {hasConfirmation(booking) && <button type="button" className="traveller-button traveller-button-secondary" disabled={!!downloading} onClick={() => download()}>
      <Icon name="fa-file-pdf" /> {downloading === 'confirmation' ? 'Downloading…' : 'Download booking confirmation (PDF)'}
    </button>}
    {error && <p role="alert">{error}</p>}
    {showHistory && <h3>Transaction history</h3>}
    {!transfers.length && <p>No transfers have been submitted.</p>}
    {!!transfers.length && <ul className="journey-transfers">{transfers.map((transfer) => {
      const status = transfer.status === 'approved' ? 'Verified' : transfer.status === 'pending' ? 'Awaiting verification' : 'Rejected'
      return <li key={transfer.id} id={'receipt-' + transfer.id} tabIndex={-1}>
        <div><strong>{formatINR(transfer.amountPaise / 100)} · {transfer.method === 'bank' ? 'Bank transfer' : 'UPI'}</strong>
          <span>{status} · {formatDate(transfer.reviewedAt || transfer.submittedAt)}</span>
          <span className="journey-reference">UTR {transfer.reference}</span>
          {transfer.reason && <span>{transfer.reason}</span>}
        </div>
        {transfer.status === 'approved' && <button type="button" className="traveller-button traveller-button-secondary" disabled={!!downloading} onClick={() => download(transfer)}>
          {downloading === transfer.id ? 'Downloading…' : 'Download receipt'}
        </button>}
      </li>
    })}</ul>}
  </div>
}

export function useCustomerTrip(bookingId, token, revision, logout) {
  const [result, setResult] = useState(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetchMyBooking(bookingId, token, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ id: bookingId, data })
    }).catch((error) => {
      if (controller.signal.aborted) return
      if (error.response?.status === 401) logout()
      else setResult({ id: bookingId, error: error.response?.status === 404 ? 'This booking is unavailable for your account.' : 'Could not load the booking.' })
    })
    return () => controller.abort()
  }, [bookingId, token, revision, retry, logout])
  return { data: result?.id === bookingId ? result.data : undefined, error: result?.id === bookingId ? result.error : undefined,
    refresh: () => { setResult(null); setRetry((value) => value + 1) } }
}
