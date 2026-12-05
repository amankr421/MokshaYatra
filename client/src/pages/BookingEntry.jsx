import React, { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useBooking } from '../context/BookingContext'
import { displayPrices } from '../utils/packagePrices'

export default function BookingEntry() {
  const { startBooking, openPlanSelection } = useBooking()
  const [query] = useSearchParams()
  const plan = query.get('package')
  const count = Number(query.get('travellers'))
  const travellers = Number.isInteger(count) && count >= 1 && count <= 10 ? count : 1

  function book() {
    if (Object.hasOwn(displayPrices, plan)) startBooking(plan, travellers)
    else openPlanSelection()
  }

  useEffect(() => {
    book()
    // Open just once for each intended package and party size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, travellers])

  return (
    <main className="site-info-page motion-page">
      <h1>Book your Gaya Ji trip</h1>
      <button className="auth-btn" type="button" onClick={book}>Open booking</button>
      <p><Link to="/dashboard">My bookings</Link></p>
    </main>
  )
}
