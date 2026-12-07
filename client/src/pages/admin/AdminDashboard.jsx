import React, { lazy, Suspense, useEffect, useState } from 'react'
import { useAdminAuth } from '../../context/AdminAuthContext'
import { fetchAllBookings, fetchBookingCustomers, fetchBookingStats, fetchDeletedBookings, fetchEnquiries, replyToEnquiry, resolveEnquiry, restoreBooking, reviewTransfer, saveTripPlan, trashBooking, updateBookingStatus } from '../../services/api'
import Sidebar from '../../components/admin/Sidebar'
import TopBar from '../../components/admin/TopBar'
import StatsGrid from '../../components/admin/StatsGrid'
import BookingsTable from '../../components/admin/BookingsTable'
import BookingDetailModal from '../../components/admin/BookingDetailModal'
import PaymentSettingsPanel from '../../components/admin/PaymentSettingsPanel'
import AdminSecurityPanel from '../../components/admin/AdminSecurityPanel'
import WebsitePanel from '../../components/admin/WebsitePanel'
import ReviewModeration from '../../components/admin/ReviewModeration'
import EnquiryThread from '../../components/common/EnquiryThread'
import { downloadCSV, formatDate, generateBookingsCSV, whatsappLink } from '../../utils/adminHelpers'
import '../../styles/admin-dashboard.css'
import '../../styles/admin-operations.css'

const TourismInbox = lazy(() => import('../../tourism/TourismAdmin').then((module) => ({ default: module.TourismInbox })))
const TourismCatalogAdmin = lazy(() => import('../../tourism/TourismAdmin').then((module) => ({ default: module.TourismCatalogAdmin })))
const AdminNotifications = lazy(() => import('../../notifications/AdminNotifications'))

const OPTIONS = {
  bookings: [['pending', 'Requested'], ['contacted', 'Contacted'], ['confirmed', 'Confirmed'], ['completed', 'Completed'], ['cancelled', 'Cancelled']],
  payments: [['pending', 'Verification pending'], ['balance_due', 'Balance due'], ['partial', 'Advance verified'], ['approved', 'Paid in full'], ['rejected', 'Rejected'], ['not_submitted', 'Awaiting payment']],
  enquiries: [['open', 'Open']],
}

function Customers({ items }) {
  if (!items.length) return <p className="admin-inset">No customers match your search.</p>
  return (
    <div className="table-wrapper">
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Bookings</th><th>Last booked</th><th>Contact</th></tr></thead>
        <tbody>
          {items.map((customer) => (
            <tr key={customer._id}>
              <td>{customer.name}</td><td>{customer.email}</td><td>{customer.mobile}</td>
              <td>{customer.bookings}</td><td>{formatDate(customer.lastBookingAt)}</td>
              <td><a href={whatsappLink(customer.mobile, `Namaste ${customer.name}, this is MokshaYatra.`)} target="_blank" rel="noopener noreferrer">Open WhatsApp</a></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function AdminDashboard() {
  const { currentAdmin, logout, sessionExpired } = useAdminAuth()
  const [section, setSection] = useState('dashboard')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [enquiryCategory, setEnquiryCategory] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [stats, setStats] = useState(null)
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [reportDates, setReportDates] = useState({ from: '', to: '' })

  useEffect(() => {
    if (section.startsWith('tourism') || ['settings', 'security', 'reviews', 'website', 'notifications'].includes(section)) return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const params = { page, search, ...(section === 'reports' ? reportDates : {}) }
        if (section === 'bookings') params.status = filter
        if (section === 'payments') params.paymentStatus = filter
        let response
        if (section === 'enquiries') response = await fetchEnquiries({ page, open: filter === 'open', category: enquiryCategory }, abort.signal)
        else if (section === 'customers') response = await fetchBookingCustomers(params, abort.signal)
        else if (section === 'trash') response = await fetchDeletedBookings(params, abort.signal)
        else response = await fetchAllBookings(params, abort.signal)
        if (abort.signal.aborted) return
        if (page > 1 && response.data.length === 0) {
          setPage(page - 1)
          return
        }
        setResult(response)
        if (section === 'dashboard' || section === 'reports') {
          const overview = await fetchBookingStats(abort.signal, section === 'reports' ? reportDates : undefined)
          if (!abort.signal.aborted) setStats(overview.data)
        }
      } catch (err) {
        if (abort.signal.aborted) return
        if (err.response?.status === 401) sessionExpired()
        else setError(err.response?.data?.message || 'Could not load admin data.')
      }
    }, search ? 250 : 0)
    return () => { clearTimeout(timer); abort.abort() }
    // Session expiry is used only as an error callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, search, filter, page, revision, reportDates, enquiryCategory])

  function resetList() {
    setResult(null)
    setStats(null)
    setError('')
  }

  function chooseSection(value, initialFilter = value === 'payments' ? 'pending' : value === 'enquiries' ? 'open' : '') {
    if (value === section && initialFilter === filter) return
    resetList()
    setNotice('')
    setActionError('')
    setSection(value)
    setSearch('')
    setFilter(initialFilter)
    setEnquiryCategory('')
    setPage(1)
  }

  async function mutate(operation) {
    if (busy) return
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const response = await operation()
      if (response?.data?.bookingId) setSelected(response.data)
      setRevision((value) => value + 1)
      return true
    } catch (err) {
      if (err.response?.status === 401) sessionExpired()
      else setActionError(err.response?.data?.message || 'Could not save. Please try again.')
      if (err.response?.status === 409) setRevision((value) => value + 1)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function moveToTrash(booking) {
    const hasLivePayment = booking.payment.mode !== 'demo' && (
      booking.payment.paidAmount > 0 || booking.payment.legacyReportedAmount > 0 ||
      booking.payment.transfers?.some(({ status }) => status === 'pending')
    )
    const warning = hasLivePayment ? '\n\nThis booking has a verified, pending or reported payment. Handle any refund separately.' : ''
    if (!window.confirm(`Move ${booking.bookingId} to Deleted bookings? You can restore it for 30 days.${warning}`)) return
    if (await mutate(() => trashBooking(booking.bookingId))) {
      setSelected(null)
      resetList()
      setNotice('Booking moved to Deleted bookings.')
    }
  }

  async function restoreFromTrash(booking) {
    if (await mutate(() => restoreBooking(booking.bookingId))) {
      resetList()
      setNotice('Booking restored.')
    }
  }

  async function openTourismBooking(id) {
    const { data } = await fetchAllBookings({ service: 'tourism', search: id })
    const booking = data.find((item) => item.bookingId === id)
    if (!booking) throw new Error('This tourism booking is unavailable.')
    setSelected(booking)
  }

  const pages = result ? Math.max(1, Math.ceil(result.total / result.limit)) : 1

  return (
    <div className="admin-dashboard-page">
      <div className="admin-wrapper">
        <Sidebar activeSection={section} onSelectSection={chooseSection} admin={currentAdmin} onLogout={() => mutate(logout)} />
        <main className="main-content">
          <TopBar section={section} searchQuery={search} onSearchChange={(value) => {
            resetList()
            setSearch(value)
            setPage(1)
          }} />
          {['dashboard', 'reports'].includes(section) && stats && <StatsGrid stats={stats} />}
          {section === 'dashboard' && (
            <div className="admin-booking-actions admin-quick-actions">
              <button className="modal-btn btn-primary" onClick={() => chooseSection('payments')}>Review pending payments</button>
              <button className="modal-btn btn-secondary" onClick={() => chooseSection('payments', 'balance_due')}>View balances due</button>
            </div>
          )}
          {actionError && !selected && <p className="admin-error admin-inset" role="alert">{actionError}</p>}
          {notice && <p className="admin-inset" role="status">{notice}</p>}
          {section === 'settings' ? <PaymentSettingsPanel sessionExpired={sessionExpired} twoFactorEnabled={currentAdmin.twoFactorEnabled} />
            : section === 'security' ? <AdminSecurityPanel admin={currentAdmin} sessionExpired={sessionExpired} />
            : section === 'website' ? <WebsitePanel sessionExpired={sessionExpired} />
            : section === 'reviews' ? <ReviewModeration sessionExpired={sessionExpired} />
            : section === 'notifications' ? <Suspense fallback={<p className="admin-inset" role="status">Loading…</p>}>
              <AdminNotifications sessionExpired={sessionExpired} />
            </Suspense>
            : section.startsWith('tourism') ? <Suspense fallback={<p className="admin-inset" role="status">Loading…</p>}>
              {section === 'tourismInbox' ? <TourismInbox sessionExpired={sessionExpired} onOpenBooking={openTourismBooking} bookingRevision={revision} />
                : <TourismCatalogAdmin key={section} sessionExpired={sessionExpired} kind={section === 'tourismDestinations' ? 'destinations' : 'packages'} />}
            </Suspense>
            : <section className="table-card">
            <div className="table-header">
              <h2 className="table-title">{section === 'enquiries' ? 'Inbox' : section === 'customers' ? 'Customer directory' : section === 'trash' ? 'Trash' : 'Bookings'}</h2>
              <div className="table-filters">
                {OPTIONS[section] && <label>Filter <select value={filter} onChange={(event) => {
                  resetList()
                  setFilter(event.target.value)
                  setPage(1)
                }}>
                  <option value="">All</option>
                  {OPTIONS[section].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select></label>}
                {section === 'enquiries' && <label>Customer type <select value={enquiryCategory} onChange={(event) => {
                  resetList()
                  setEnquiryCategory(event.target.value)
                  setPage(1)
                }}>
                  <option value="">All customers</option>
                  <option value="booked">Booking customers</option>
                  <option value="account">Signed-in customers without a booking</option>
                </select></label>}
                {section === 'reports' && <div className="admin-report-dates">
                  <label>From <input type="date" value={reportDates.from} max={reportDates.to || undefined}
                    onChange={(event) => { resetList(); setPage(1); setReportDates({ ...reportDates, from: event.target.value }) }} /></label>
                  <label>To <input type="date" value={reportDates.to} min={reportDates.from || undefined}
                    onChange={(event) => { resetList(); setPage(1); setReportDates({ ...reportDates, to: event.target.value }) }} /></label>
                </div>}
                {!['enquiries', 'customers', 'trash'].includes(section) && result?.data.length > 0 && (
                  <button type="button" className="export-btn" onClick={() => downloadCSV(generateBookingsCSV(result.data), 'mokshayatra-bookings.csv')}>Export this page</button>
                )}
              </div>
            </div>
            {section === 'trash' && <p className="admin-inset">Restore bookings here within 30 days. Expired bookings are removed automatically.</p>}
            {error && <p className="admin-error admin-inset" role="alert">{error} <button type="button" onClick={() => {
              resetList()
              setRevision((value) => value + 1)
            }}>Retry</button></p>}
            {!result && !error && <p className="admin-inset" role="status">Loading…</p>}
            {result && section === 'enquiries' && <div className="admin-inset">
              {result.data.length === 0 && <p>No enquiries match these filters.</p>}
              {result.data.map((item) => <EnquiryThread key={item._id} item={item} admin busy={busy}
                onReply={(id, message) => mutate(() => replyToEnquiry(id, message))}
                onResolve={(id, count) => mutate(() => resolveEnquiry(id, count))} />)}
            </div>}
            {result && section === 'customers' && <Customers items={result.data} />}
            {result && !['enquiries', 'customers'].includes(section) &&
              <BookingsTable bookings={result.data} busy={busy} onView={(booking) => { setActionError(''); setSelected(booking) }}
                onDelete={['dashboard', 'bookings'].includes(section) ? moveToTrash : undefined}
                onRestore={section === 'trash' ? restoreFromTrash : undefined} />}
            {result && pages > 1 && <nav className="admin-inset admin-pagination" aria-label="Results pages">
              <button type="button" disabled={page === 1} onClick={() => { resetList(); setPage(page - 1) }}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button type="button" disabled={page === pages} onClick={() => { resetList(); setPage(page + 1) }}>Next</button>
            </nav>}
          </section>}
        </main>
      </div>
      {selected && <BookingDetailModal booking={selected} busy={busy} error={actionError} onClose={() => {
        setSelected(null)
        setActionError('')
      }} onReview={(id, payload) => mutate(() => reviewTransfer(selected.bookingId, id, payload))}
      onTripSave={(payload) => mutate(() => saveTripPlan(selected.bookingId, payload))}
      onDelete={moveToTrash}
      onBookingStatus={(status) => {
        if (window.confirm(`Update booking to ${status}?`)) mutate(() => updateBookingStatus(selected.bookingId, status))
      }} />}
    </div>
  )
}
