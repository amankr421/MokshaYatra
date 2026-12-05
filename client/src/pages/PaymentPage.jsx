import React, { useEffect } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useBooking } from '../context/BookingContext'
import { useAuth } from '../context/AuthContext'

export default function PaymentPage() {
  const { hash } = useLocation()
  const { openPayment, busy } = useBooking()
  const { currentUser, loading } = useAuth()
  const values = new URLSearchParams(hash.slice(1))
  const bookingId = values.get('booking')
  const access = values.get('access')
  useEffect(() => {
    if (!loading && bookingId && (access || currentUser)) openPayment(bookingId, access)
    // Open once for each link, keeping the button available when the dialog closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId, access, currentUser?.id, loading])
  if (!access && loading) return <p className="site-info-page" role="status">Checking your account…</p>
  if (bookingId && !access && !currentUser) return <Navigate to="/login" state={{ returnTo: '/payment' + hash }} replace />
  return (
    <main className="site-info-page motion-page">
      <h1>Booking payment</h1>
      {bookingId && (access || currentUser)
        ? <button className="auth-btn" type="button" disabled={busy} onClick={() => openPayment(bookingId, access)}>View payment details</button>
        : <p>This payment link is incomplete. Open the full link shared by MokshaYatra or sign in to view your bookings.</p>}
      <p><Link to="/dashboard">My bookings</Link></p>
    </main>
  )
}
