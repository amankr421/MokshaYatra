import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useBooking } from '../context/BookingContext'
import SectionReveal from '../components/common/SectionReveal'
import MyEnquiries from '../components/booking/MyEnquiries'
import MyTours, { MyTourBookings } from '../tourism/MyTours'
import { cssImage, useSiteContent } from '../context/SiteContentContext'
import { fetchMyBookings } from '../services/api'
import { formatDate, formatINR, getBookingStatus, getPaymentStatus } from '../utils/adminHelpers'
import { TRIP_SECTIONS } from '../utils/tripSections'
import '../styles/traveller-dashboard.css'

export default function Dashboard() {
  const { currentUser, getToken, logout } = useAuth()
  const { openPayment, bookingRevision } = useBooking()
  const { imageFor } = useSiteContent()
  const [search] = useSearchParams()
  const thread = search.get('thread') || undefined
  const tour = search.get('tour') || undefined
  const token = getToken()
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    fetchMyBookings(token, page).then((data) => {
      if (active) setResult(data)
    }).catch((err) => {
      if (!active) return
      if (err.response?.status === 401) logout()
      else setError('Could not load your bookings.')
    })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, page, retry, bookingRevision])

  function changePage(next) {
    setResult(null)
    setError('')
    setPage(next)
  }

  return (
    <main className="traveller-dashboard">
      <div className="traveller-page-heading traveller-hero motion-intro" style={{ '--site-cover': cssImage(imageFor('/assets/images/temple.jpeg', 'dashboard-cover.jpg')) }}>
        <div><h1>My bookings</h1><p>Namaste, {currentUser.firstName}. Track your payments and Gaya Ji travel plans here.</p></div>
        <div className="traveller-actions">
          <Link className="traveller-button" to="#my-enquiries">My enquiries</Link>
          <Link className="traveller-button" to="#my-tour-bookings">Tourism bookings</Link>
          <Link className="traveller-button traveller-button-secondary" to="#my-tours">Travel enquiries & quotes</Link>
          <Link className="traveller-button" to="/#packages">Browse packages</Link>
        </div>
      </div>
      {error && <p role="alert">{error} <button type="button" onClick={() => { setError(''); setRetry(retry + 1) }}>Retry</button></p>}
      {!result && !error && <p role="status">Loading your bookings…</p>}
      {result?.data.length === 0 && <p className="traveller-card">Your Gaya Ji bookings will appear here after you book a package.</p>}
      <div className="traveller-booking-grid">
        {result?.data.map((booking, index) => {
          const tripUrl = `/dashboard/bookings/${encodeURIComponent(booking.bookingId)}`
          return (
            <SectionReveal as="section" className="traveller-card" key={booking.bookingId} delay={Math.min(index, 3) * 70}>
              <h2>{booking.package.type} · {formatDate(booking.travelDate)}</h2>
              <nav className="traveller-sections traveller-booking-shortcuts" aria-label={`${booking.package.type} booking sections`}>
                {TRIP_SECTIONS.map(([id, label, icon]) => <Link key={id} to={id === 'overview' ? tripUrl : `${tripUrl}?section=${id}`}>
                  <i className={`fas ${icon}`} aria-hidden="true" /> {label}
                </Link>)}
              </nav>
              <p>Reference {booking.bookingId}</p>
              <p>{getBookingStatus(booking).text} · {getPaymentStatus(booking).text}</p>
              <dl className="traveller-amounts">
                <div><dt>Total</dt><dd>{formatINR(booking.package.price)}</dd></div>
                <div><dt>Paid</dt><dd>{formatINR(booking.payment.paidAmount)}</dd></div>
                <div><dt>Balance</dt><dd>{formatINR(booking.payment.remainingAmount)}</dd></div>
              </dl>
              {booking.payment.mode && booking.status !== 'cancelled' && (
                <button type="button" className="traveller-button traveller-button-secondary" onClick={() => openPayment(booking.bookingId)}>
                  {booking.payment.status === 'pending' || booking.payment.remainingAmount === 0 ? 'Check payment' : 'Continue payment'}
                </button>
              )}
            </SectionReveal>
          )
        })}
      </div>
      {result && (page > 1 || page * result.limit < result.total) && (
        <nav aria-label="Booking pages">
          <button type="button" disabled={page === 1} onClick={() => changePage(page - 1)}>Previous</button>
          <button type="button" disabled={page * result.limit >= result.total} onClick={() => changePage(page + 1)}>Next</button>
        </nav>
      )}
      <MyEnquiries key={thread || 'enquiries'} token={token} onSessionExpired={logout} thread={thread} />
      <MyTourBookings token={token} bookingRevision={bookingRevision} logout={logout} />
      <MyTours key={tour || 'tourism'} token={token} openPayment={openPayment} bookingRevision={bookingRevision} logout={logout} tour={tour} />
    </main>
  )
}
