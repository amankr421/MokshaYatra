import React, { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useBooking } from '../context/BookingContext'
import { useNotifications } from '../notifications/NotificationContext'
import MyEnquiries from '../components/booking/MyEnquiries'
import MyTours from '../tourism/MyTours'
import { useTourismCatalog } from '../tourism/catalog'
import { fetchCustomerTrips } from '../services/api'
import { formatDate, formatINR } from '../utils/adminHelpers'
import { BookingDocuments, DashboardNavigation, DashboardState, Icon, PaymentSummary, Status, TripCard, bookingSummary, canPay,
  closed, dashboardLink, dashboardPages, indiaDateKey, isUpcoming, paymentAction, remaining, tripLink, tripTitle, useCustomerTrip } from '../components/booking/CustomerDashboard'
import '../styles/traveller-dashboard.css'
import '../styles/customer-journeys.css'

const pageSize = 8
const statuses = ['All', 'Upcoming', 'Pending', 'Confirmed', 'Completed', 'Expired', 'Cancelled']

function useTrips(token, revision, logout) {
  const [result, setResult] = useState(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const first = await fetchCustomerTrips(token, 1, controller.signal)
        const trips = [...first.data]
        for (let page = 2; (page - 1) * first.limit < first.total && !controller.signal.aborted; page += 1) {
          const next = await fetchCustomerTrips(token, page, controller.signal)
          trips.push(...next.data)
        }
        if (!controller.signal.aborted) setResult({ trips: [...new Map(trips.map((trip) => [trip.bookingId, trip])).values()] })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.response?.status === 401) logout()
        else setResult({ error: true })
      }
    }
    load()
    return () => controller.abort()
  }, [token, revision, retry, logout])
  function applyClosure(bookingId, action) {
    setResult((previous) => previous?.trips ? { trips: action === 'delete'
      ? previous.trips.filter((trip) => trip.bookingId !== bookingId)
      : previous.trips.map((trip) => trip.bookingId === bookingId ? { ...trip, status: 'cancelled', actions: {} } : trip) } : previous)
  }
  return { ...result, applyClosure, refresh: () => { setResult(null); setRetry((value) => value + 1) } }
}

function PageLinks({ page, count, setPage }) {
  if (count <= pageSize) return null
  const pages = Math.ceil(count / pageSize)
  return <nav className="enquiry-pagination" aria-label="Booking pages">
    <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
    <span>Page {page} of {pages}</span>
    <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
  </nav>
}

function TripList({ trips, catalog, today, search, setSearch, onClosed }) {
  const filter = search.get('status') || 'All'
  const service = search.get('service') || 'all'
  const [cursor, setCursor] = useState({ filter, service, page: 1 })
  const filtered = trips.filter((trip) => {
    if (service !== 'all' && (trip.service === 'tourism' ? 'tourism' : 'pind-daan') !== service) return false
    if (filter === 'Upcoming') return isUpcoming(trip, today)
    if (filter === 'Pending') return !closed(trip) && (['pending', 'contacted'].includes(trip.status) || trip.payment.status === 'pending')
    if (filter === 'Expired') return trip.status !== 'cancelled' && !!trip.checkout?.expired
    return filter === 'All' || trip.status === filter.toLowerCase()
  })
  const page = cursor?.filter === filter && cursor.service === service ? Math.min(cursor.page, Math.max(1, Math.ceil(filtered.length / pageSize))) : 1
  function change(key, value) {
    const next = new URLSearchParams(search)
    next.set(key, value)
    setCursor(null)
    setSearch(next)
  }
  return <>
    <div className="journey-filters">
      <div className="journey-filter-options" role="group" aria-label="Booking status">
        {statuses.map((label) => <button key={label} type="button" aria-pressed={filter === label} onClick={() => change('status', label)}>{label}</button>)}
      </div>
      <label>Trip type<select value={service} onChange={(event) => change('service', event.target.value)}>
        <option value="all">All trip types</option><option value="pind-daan">Pind Daan</option><option value="tourism">Tourism</option>
      </select></label>
    </div>
    {filtered.length ? <div className="journey-trip-list">{filtered.slice((page - 1) * pageSize, page * pageSize).map((booking) =>
      <TripCard key={booking.bookingId} booking={booking} catalog={catalog} onClosed={onClosed} />)}</div> :
      <DashboardState title="No trips match this view" message="Change the filters or browse a package to plan your next journey." />}
    <PageLinks page={page} count={filtered.length} setPage={(next) => setCursor({ filter, service, page: next })} />
  </>
}

function PaymentDetail({ bookingId, token, revision, logout }) {
  const detail = useCustomerTrip(bookingId, token, revision, logout)
  if (detail.error) return <DashboardState title={detail.error} onRetry={detail.refresh} />
  if (!detail.data) return <DashboardState loading title="Loading payment details" />
  return <div className="journey-payment-detail">
    <PaymentSummary booking={detail.data} />
    <BookingDocuments booking={detail.data} token={token} />
  </div>
}

function Payments({ trips, token, revision, logout, selected, select }) {
  const [current, setPage] = useState(1)
  const rows = trips.filter((trip) => (!closed(trip) && trip.payment.mode) || trip.payment.receiptCount ||
    trip.payment.pendingAmount || trip.payment.paidAmount || trip.payment.status === 'rejected')
  const selectedIndex = rows.findIndex((booking) => booking.bookingId === selected)
  const page = selectedIndex >= 0 ? Math.floor(selectedIndex / pageSize) + 1 : Math.min(current, Math.max(1, Math.ceil(rows.length / pageSize)))
  if (!rows.length) return <DashboardState title="No payments or receipts yet" message="Payment instructions and verified receipts will appear here when available." />
  return <div className="journey-payment-list">
    {rows.slice((page - 1) * pageSize, page * pageSize).map((booking) => {
      const open = selected === booking.bookingId
      return <article className="journey-payment-row" key={booking.bookingId}>
        <button type="button" className="journey-payment-toggle" aria-expanded={open} onClick={() => select(open ? '' : booking.bookingId)}>
          <span className="journey-slot"><Icon name="fa-wallet" /></span>
          <span><strong>{tripTitle(booking)}</strong><small>{booking.bookingId}</small></span>
          <span className="journey-payment-row-total"><strong>{formatINR(booking.package.price)}</strong><small>{booking.payment.status === 'pending' ? 'Verification pending' :
            remaining(booking) > 0 && !closed(booking) ? formatINR(remaining(booking)) + ' due' : formatINR(booking.payment.paidAmount) + ' verified'}</small></span>
          <Icon name={open ? 'fa-chevron-up' : 'fa-chevron-down'} />
        </button>
        {open && <PaymentDetail bookingId={booking.bookingId} token={token} revision={revision} logout={logout} />}
      </article>
    })}
    <PageLinks page={page} count={rows.length} setPage={(next) => { select(''); setPage(next) }} />
  </div>
}

function Overview({ trips, currentUser, catalog, today, notifications }) {
  const { config, openPayment } = useBooking()
  const summary = bookingSummary(trips, today)
  const reminders = trips.filter((trip) => !closed(trip) && (canPay(trip, config) || trip.payment.status === 'pending' || trip.tourismStage === 'offer_pending'))
    .sort((a, b) => String(a.checkout?.balanceDeadline || a.travelDate).localeCompare(String(b.checkout?.balanceDeadline || b.travelDate))).slice(0, 3)
  const upcoming = trips.filter((trip) => isUpcoming(trip, today)).sort((a, b) => Date.parse(a.travelDate) - Date.parse(b.travelDate)).slice(0, 3)
  const metrics = [
    ['Upcoming trips', summary.upcoming, 'fa-calendar-alt', dashboardLink('trips', { status: 'Upcoming' })],
    ['Awaiting payment', summary.awaiting, 'fa-credit-card', dashboardLink('payments')],
    ['Confirmed trips', summary.confirmed, 'fa-check-circle', dashboardLink('trips', { status: 'Confirmed' })],
    ['Outstanding balance', formatINR(summary.outstanding), 'fa-wallet', dashboardLink('payments')],
    ['Completed trips', summary.completed, 'fa-flag-checkered', dashboardLink('trips', { status: 'Completed' })],
  ]
  return <>
    <header className="journey-welcome"><h1>Namaste, {currentUser.firstName}</h1><p>Manage your journeys, payments and conversations with our team.</p>
      <Link className="traveller-button" to="/travel-packages">Explore travel packages <Icon name="fa-arrow-right" /></Link></header>
    <div className="journey-metrics">{metrics.map(([label, value, icon, url]) => <Link key={label} to={url}>
      <Icon name={icon} /><strong>{value}</strong><span>{label}</span>
    </Link>)}</div>
    {!!reminders.length && <section className="journey-attention">
      <h2><Icon name="fa-clock" /> Needs your attention</h2>
      {reminders.map((trip) => <div key={trip.bookingId}>
        <div><strong>{tripTitle(trip)}</strong><p>{trip.payment.status === 'pending' ? 'Transfer awaiting verification' : trip.tourismStage === 'offer_pending' ? 'Revised quotation ready to review' :
          formatINR(remaining(trip)) + (trip.checkout?.balanceDeadline ? ' due by ' + formatDate(trip.checkout.balanceDeadline) : ' to pay')}</p></div>
        {canPay(trip, config) ? <button type="button" className="traveller-button" onClick={() => openPayment(trip.bookingId)}>{paymentAction(trip)}</button>
          : <Link className="journey-text-link" to={tripLink(trip.bookingId, trip.payment.status === 'pending' ? 'payment' : undefined)}>View details</Link>}
      </div>)}
    </section>}
    <div className="journey-overview-grid">
      <section><div className="journey-section-heading"><h2>Upcoming journeys</h2><Link to={dashboardLink('trips')} className="journey-text-link">My trips</Link></div>
        {upcoming.length ? <div className="journey-trip-list">{upcoming.map((booking) => <TripCard key={booking.bookingId} booking={booking} catalog={catalog} compact />)}</div> :
          <DashboardState title="No upcoming trips" message="Your next journey will appear here once booked." />}
      </section>
      <section className="journey-activity"><div className="journey-section-heading"><h2>Recent activity</h2><Link to="/dashboard/notifications" className="journey-text-link">View all</Link></div>
        {notifications?.items?.length ? <ul>{notifications.items.slice(0, 4).map((notice) => <li key={notice.id}>
          {notice.action_url ? <Link to={notice.action_url} onClick={() => { if (!notice.read_at) notifications.markRead(notice.id).catch(() => {}) }}>{notice.title}</Link> : <strong>{notice.title}</strong>}
          <small>{formatDate(notice.created_at)}</small>
        </li>)}</ul> : <p>Your booking and account updates will appear here.</p>}
      </section>
    </div>
  </>
}

export default function Dashboard() {
  const { currentUser, getToken, logout } = useAuth()
  const { bookingRevision } = useBooking()
  const notifications = useNotifications()
  const catalog = useTourismCatalog()
  const [search, setSearch] = useSearchParams()
  const { hash, state } = useLocation()
  const [bookingNotice, setBookingNotice] = useState('')
  const thread = search.get('thread') || undefined
  const tour = search.get('tour') || undefined
  const supportBooking = search.get('booking')
  const unreadThreads = new Set((notifications?.items || []).filter((notice) => !notice.read_at && notice.category === 'enquiry')
    .map((notice) => (notice.action_url || '').match(/\?thread=([a-f0-9]{24})#my-enquiries/i)?.[1]).filter(Boolean))
  const requested = search.get('view')
  const legacy = tour || hash === '#my-tours' ? 'requests' : thread || hash === '#my-enquiries' ? 'support' : hash === '#my-tour-bookings' ? 'trips' : 'overview'
  const view = dashboardPages.some(([id]) => id === requested) ? requested : legacy
  const checkoutSearch = !requested && hash === '#my-tour-bookings' ? new URLSearchParams({ service: 'tourism' }) : search
  const token = getToken()
  const result = useTrips(token, bookingRevision, logout)
  const today = indiaDateKey(new Date())
  return <main className="traveller-dashboard journey-dashboard">
    <DashboardNavigation view={view} />
    <div className="journey-main">
      {view !== 'overview' && <header className="journey-heading"><h1>{dashboardPages.find(([id]) => id === view)?.[1]}</h1></header>}
      {(bookingNotice || state?.bookingNotice) && <p className="journey-booking-notice" role="status">{bookingNotice || state.bookingNotice}</p>}
      {['overview', 'trips', 'payments'].includes(view) && (!result.trips ?
        result.error ? <DashboardState title="Could not load your trips" onRetry={result.refresh} /> : <DashboardState loading /> :
        view === 'overview' ? <Overview trips={result.trips} currentUser={currentUser} catalog={catalog} today={today} notifications={notifications} /> :
          view === 'trips' ? <TripList trips={result.trips} catalog={catalog} today={today} search={checkoutSearch}
            setSearch={(next) => { next.set('view', 'trips'); setSearch(next) }} onClosed={(id, action) => {
              result.applyClosure(id, action)
              setBookingNotice(action === 'delete' ? 'Booking removed from My Trips.' : 'Booking request cancelled.')
            }} />
            : <Payments trips={result.trips} token={token} revision={bookingRevision} logout={logout} selected={search.get('booking')}
              select={(id) => setSearch(id ? { view: 'payments', booking: id } : { view: 'payments' })} />)}
      {view === 'requests' && <MyTours key={tour || 'tourism'} token={token} bookingRevision={bookingRevision} logout={logout} tour={tour} />}
      {view === 'support' && <MyEnquiries key={thread || supportBooking || 'enquiries'} token={token} onSessionExpired={logout} thread={thread}
        booking={/^[A-Za-z0-9-]{8,70}$/.test(supportBooking || '') ? supportBooking : undefined} unreadThreads={unreadThreads} />}
      {view === 'profile' && <section className="traveller-card journey-profile">
        <div className="journey-profile-avatar">{currentUser.firstName?.slice(0, 1).toUpperCase()}</div>
        <div><h2>{[currentUser.firstName, currentUser.lastName].filter(Boolean).join(' ')}</h2><p>MokshaYatra customer</p></div>
        <dl className="traveller-details"><div><dt>Email</dt><dd>{currentUser.email}</dd></div>{currentUser.phone && <div><dt>Mobile</dt><dd>{currentUser.phone}</dd></div>}</dl>
        <div className="traveller-actions"><Link className="traveller-button traveller-button-secondary" to="/forgot-password" state={{ email: currentUser.email }}>Reset password</Link>
          <button className="traveller-button traveller-button-secondary" type="button" onClick={logout}>Sign out</button></div>
      </section>}
    </div>
  </main>
}
