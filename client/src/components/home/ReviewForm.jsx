import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { fetchReviewBookings, submitReview } from '../../services/api'
import { formatDate } from '../../utils/adminHelpers'

export default function ReviewForm() {
  const { currentUser, getToken } = useAuth()
  const token = getToken()
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [bookings, setBookings] = useState(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!token || !open) return
    const controller = new AbortController()
    fetchReviewBookings(token, page, controller.signal).then((response) => {
      if (!controller.signal.aborted) setBookings(response)
    }).catch((err) => {
      if (!controller.signal.aborted) setError(err.response?.data?.message || 'Could not load your bookings.')
    })
    return () => controller.abort()
  }, [open, page, revision, token])

  function changePage(value) { setBookings(null); setError(''); setPage(value) }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const { bookingId, rating, message } = Object.fromEntries(new FormData(form))
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await submitReview(token, { bookingId, rating: Number(rating), message })
      form.reset()
      setStatus('Review submitted. It will appear after approval.')
      setRevision((value) => value + 1)
    } catch (err) {
      setError(err.response?.data?.message || 'Could not submit your review. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!currentUser) return <p className="review-prompt"><Link to="/login" state={{ returnTo: '/#testimonials' }}>Sign in</Link> to review a package you booked.</p>

  return <details className="review-form" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Write a review</summary>
    {open && <>
      <p>One review per booking. Your first name and last initial appear when it’s approved.</p>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error} {!bookings && <button type="button" onClick={() => { setError(''); setRevision((value) => value + 1) }}>Retry</button>}</p>}
      {!bookings && !error && <p role="status">Loading your bookings…</p>}
      {bookings?.data.length === 0 && <p>Book a package to leave a review. <Link to="/#packages">See packages</Link></p>}
      {bookings?.data.some(({ reviewStatus }) => !reviewStatus) && <form onSubmit={submit}>
        <label>Booking<select name="bookingId" required defaultValue="">
          <option value="" disabled>Choose a booking</option>
          {bookings.data.filter(({ reviewStatus }) => !reviewStatus).map((booking) =>
            <option key={booking.bookingId} value={booking.bookingId}>{booking.packageType} · {formatDate(booking.travelDate)} · {booking.bookingId}</option>)}
        </select></label>
        <label>Rating<select name="rating" required defaultValue="">
          <option value="" disabled>Choose a rating</option>
          {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} out of 5</option>)}
        </select></label>
        <label className="review-wide">Your review<textarea name="message" maxLength={800} rows={4} required /></label>
        <button className="review-action review-wide" disabled={busy}>{busy ? 'Submitting…' : 'Submit review'}</button>
      </form>}
      {bookings?.data.some(({ reviewStatus }) => reviewStatus) && <ul className="review-status-list">
        {bookings.data.filter(({ reviewStatus }) => reviewStatus).map((booking) => <li key={booking.bookingId}>
          {booking.packageType} · {formatDate(booking.travelDate)} · {({ pending: 'Waiting for approval', published: 'Published', hidden: 'Hidden', removed: 'Removed' })[booking.reviewStatus]}
        </li>)}
      </ul>}
      {(page > 1 || bookings?.hasMore) && <nav aria-label="Bookings to review" className="review-paging">
        <button type="button" disabled={page === 1 || busy} onClick={() => changePage(page - 1)}>Previous bookings</button>
        <button type="button" disabled={!bookings?.hasMore || busy} onClick={() => changePage(page + 1)}>Next bookings</button>
      </nav>}
    </>}
  </details>
}
