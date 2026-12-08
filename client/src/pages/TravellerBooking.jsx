import React, { useEffect, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useBooking } from '../context/BookingContext'
import { cssImage, useSiteContent } from '../context/SiteContentContext'
import SiteImage from '../components/common/SiteImage'
import { downloadMyConfirmation, downloadMyReceipt, fetchMyBooking } from '../services/api'
import { formatDate, formatINR, getBookingStatus, getPaymentStatus } from '../utils/adminHelpers'
import { CAB_EXAMPLE, cabOptions, DEFAULT_PICKUP, findHotel, hotelOptions, PACKAGE_DETAILS, PLACES_TO_VISIT, TRANSPORT_GUIDE } from '../utils/travelGuide'
import { TRIP_SECTIONS } from '../utils/tripSections'
import { acceptTourPrice, cancelTourBooking } from '../tourism/api'
import { TourPrice } from '../tourism/TourPrice'
import { tourBookingState } from '../tourism/MyTours'
import '../styles/traveller-dashboard.css'

function DetailsList({ entries }) {
  return (
    <dl className="traveller-details">
      {entries.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'To be confirmed'}</dd></div>)}
    </dl>
  )
}


function TripPhoto({ src, name, icon, imageKey }) {
  const [failed, setFailed] = useState(false)
  return <div className="traveller-photo">
    {src && !failed
      ? <SiteImage src={src} imageKey={imageKey} alt={name} loading="lazy" onError={() => setFailed(true)} />
      : <i className={'fas ' + icon} aria-hidden="true" />}
  </div>
}

function PlaceCard({ item, icon, linkLabel }) {
  return (
    <article className="traveller-place">
      <TripPhoto key={item.photo} src={item.photo} imageKey={item.imageKey} name={item.name} icon={icon} />
      <div className="traveller-place-copy">
        {item.area && <span className="traveller-area">{item.area}</span>}
        <h3>{item.name}</h3>
        {(item.description || item.address) && <p>{item.description || item.address}</p>}
        {item.note && <p className="traveller-note">{item.note}</p>}
        {item.url && <a href={item.url} target="_blank" rel="noreferrer">{linkLabel}</a>}
        {item.credit && <small><a href={item.photoSource || item.url} target="_blank" rel="noreferrer">Photo · {item.credit}</a></small>}
      </div>
    </article>
  )
}

export default function TravellerBooking() {
  const { bookingId } = useParams()
  const { getToken, logout } = useAuth()
  const { openPayment, bookingRevision } = useBooking()
  const { imageFor } = useSiteContent()
  const token = getToken()
  const [booking, setBooking] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [receiptError, setReceiptError] = useState('')
  const [downloading, setDownloading] = useState(null)
  const [retry, setRetry] = useState(0)
  const [cancelError, setCancelError] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const { hash } = useLocation()
  const tourism = booking?.service === 'tourism'
  const section = tourism ? 'payment' : TRIP_SECTIONS.find(([id]) => id === searchParams.get('section'))?.[0] ?? 'overview'

  useEffect(() => {
    const controller = new AbortController()
    setLoadError('')
    fetchMyBooking(bookingId, token, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setBooking(data)
    }).catch((error) => {
      if (controller.signal.aborted) return
      if (error.response?.status === 401) logout()
      else setLoadError(error.response?.status === 404 ? 'This booking is unavailable for your account.' : 'Could not load the trip details.')
    })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId, token, bookingRevision, retry])

  useEffect(() => {
    if (booking?.bookingId !== bookingId || !hash.startsWith('#receipt-')) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' })
  }, [booking, bookingId, hash])

  async function download(transfer) {
    setReceiptError('')
    setDownloading(transfer?.id || 'confirmation')
    try {
      const pdf = transfer ? await downloadMyReceipt(bookingId, transfer.id, token) : await downloadMyConfirmation(bookingId, token)
      const url = URL.createObjectURL(pdf)
      const link = document.createElement('a')
      link.href = url
      link.download = transfer ? `${transfer.receiptNumber || 'MokshaYatra-receipt'}.pdf` : `${bookingId}-confirmation.pdf`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setReceiptError(transfer ? 'Could not download this receipt. Please try again.' : 'Could not download your booking confirmation. Please try again.')
    } finally {
      setDownloading(null)
    }
  }

  if (loadError || booking?.bookingId !== bookingId) {
    return <main className="traveller-dashboard">
      <Link to="/dashboard">Back to My Bookings</Link>
      {loadError
        ? <p role="alert">{loadError} <button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></p>
        : <p role="status">Loading your trip…</p>}
    </main>
  }

  const { trip = {}, payment, traveller } = booking
  const plan = PACKAGE_DETAILS.find(({ key }) => key === booking.package.type)
  const hotel = findHotel(trip.hotelName)
  const savedStops = (trip.sightseeing || []).map((stop) => {
    const place = PLACES_TO_VISIT.find(({ name }) => name.toLowerCase() === stop.name.trim().toLowerCase())
    return { ...place, ...stop, photo: stop.photoUrl || place?.photo, imageKey: stop.photoUrl ? undefined : place?.imageKey, credit: stop.photoUrl ? undefined : place?.credit }
  })
  const suggestedPlaces = PLACES_TO_VISIT.filter(({ name }) => !savedStops.some((stop) => stop.name.toLowerCase() === name.toLowerCase()))
  const payments = payment.transfers || []
  const total = booking.package.price
  const travelStatus = tourism ? tourBookingState(booking) : getBookingStatus(booking).text
  const proposedDayTwo = new Date(Date.parse(booking.travelDate) + 86400000)
  const steps = [
    ['Booked', formatDate(booking.createdAt)],
    ['First payment verified', payment.paidAmount > 0 ? 'Verified' : 'Pending'],
    ['Trip', travelStatus],
    ['Final balance', payment.remainingAmount === 0 ? 'Paid' : `${formatINR(payment.remainingAmount)} due`],
  ]

  return (
    <main className="traveller-dashboard">
      <div className="traveller-page-heading traveller-hero traveller-hero-trip motion-intro" style={{ '--site-cover': cssImage(imageFor('/assets/images/mahabodhi.png', 'trip-cover.jpg')) }}>
        <div>
          <Link to={tourism ? '/dashboard#my-tour-bookings' : '/dashboard'}>← {tourism ? 'My Tourism Bookings' : 'My Bookings'}</Link>
          <h1>{tourism ? booking.package.type : `Gaya Ji · ${booking.package.type} package`}</h1>
          <p>{formatDate(booking.travelDate)} · {booking.peopleCount} traveller(s) · {travelStatus}</p>
          <p className="traveller-reference">{bookingId}</p>
        </div>
        <button className="traveller-button traveller-button-secondary" type="button" onClick={() => setRetry((value) => value + 1)}>Refresh trip details</button>
      </div>
      {!tourism && <nav className="traveller-sections" aria-label="Trip categories">
        {TRIP_SECTIONS.map(([id, label, icon]) => <button key={id} type="button" aria-pressed={section === id}
          onClick={() => setSearchParams(id === 'overview' ? {} : { section: id }, { replace: true })}><i className={'fas ' + icon} aria-hidden="true" /> {label}</button>)}
      </nav>}
      {!tourism && <ol className="traveller-progress" aria-label="Booking progress">
        {steps.map(([label, value]) => <li key={label}><strong>{label}</strong><span>{value}</span></li>)}
      </ol>}
      {tourism && <section className="traveller-card my-enquiries">
        <h2>Tourism booking progress</h2><p>{travelStatus}</p>
        {booking.tourismTravel && <p>Pickup {booking.tourismTravel.pickup} · Drop-off {booking.tourismTravel.drop}</p>}
        {booking.tourismPricing && <TourPrice price={booking.tourismPricing} />}
        {booking.tourismPriceOffer && <div className="tour-form">
          <h3>{booking.tourismPriceOffer.acceptedAt ? 'Accepted revised price' : 'Revised price offer'}</h3>
          <p><strong>{formatINR(booking.tourismPriceOffer.totalPaise / 100)}</strong></p>
          <p className="tour-preserve-lines">{booking.tourismPriceOffer.reason}</p>
          {booking.status === 'pending' && booking.tourismStage === 'offer_pending' && <button className="tour-button" type="button" disabled={cancelling} onClick={async () => {
            setCancelling(true)
            setCancelError('')
            try { await acceptTourPrice(bookingId, booking.tourismPriceOffer.revision, token); setRetry((value) => value + 1) }
            catch (e) { setCancelError(e.response?.data?.message || 'Could not accept the offer. Try again.') }
            finally { setCancelling(false) }
          }}>Accept revised total</button>}
        </div>}
        {Array.isArray(booking.tourismPricing?.itinerary) && <><h3>Itinerary</h3><ol className="tour-itinerary">{booking.tourismPricing.itinerary.map((day, i) => <li key={i}><strong>{day.title}</strong><p>{day.text}</p></li>)}</ol></>}
        {booking.tourismPricing?.journey && <p className="tour-preserve-lines">{booking.tourismPricing.journey}</p>}
        {[...(booking.tourismActivity || []), ...(booking.statusHistory || [])].length > 0 && <ol className="traveller-progress" aria-label="Tourism activity">
          {[...(booking.tourismActivity || []), ...(booking.statusHistory || [])].map((event, index) => <li key={index}>
            <strong>{({ requested: 'Request received', available: 'Availability approved', offer_pending: 'Revised price sent', offer_accepted: 'Revised price accepted', payment_requested: 'Payment requested', rejected: 'Unavailable', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled' })[event.stage || event.status] || event.status}</strong>
            <span>{formatDate(event.at || event.changedAt)}</span></li>)}
        </ol>}
        {booking.status === 'pending' && ['requested', 'available', 'offer_pending'].includes(booking.tourismStage) ? <button type="button" className="traveller-button traveller-button-secondary" disabled={cancelling} onClick={async () => {
          if (!window.confirm('Cancel this unpaid tourism request?')) return
          setCancelling(true); setCancelError('')
          try { await cancelTourBooking(bookingId, token); setRetry((n) => n + 1) }
          catch (e) { setCancelError(e.response?.data?.message || 'Could not cancel the booking.') }
          finally { setCancelling(false) }
        }}>Cancel unpaid request</button> : !['cancelled', 'completed'].includes(booking.status) && booking.tourismStage !== 'rejected' && <Link to="/booking-policy">Changes and cancellation policy</Link>}
        {cancelError && <p role="alert">{cancelError}</p>}
      </section>}

      <div key={section} data-motion="focus" className={section === 'overview' ? 'traveller-booking-grid' : 'traveller-booking-grid traveller-booking-grid-single'}>
        {(section === 'overview' || section === 'payment') && (!tourism || payment.mode || payments.length > 0) && <section className="traveller-card">
          <h2>Payment tracker</h2>
          <p>{getPaymentStatus(booking).text}{payment.mode === 'demo' ? ' · Demo booking' : ''}</p>
          <dl className="traveller-amounts">
            <div><dt>Package total</dt><dd>{formatINR(total)}</dd></div>
            <div><dt>Verified paid</dt><dd>{formatINR(payment.paidAmount)}</dd></div>
            <div><dt>Balance due</dt><dd>{formatINR(payment.remainingAmount)}</dd></div>
            {booking.checkout?.balanceDeadline && payment.remainingAmount > 0 && <div><dt>Balance deadline</dt><dd>{formatDate(booking.checkout.balanceDeadline)} (India time)</dd></div>}
          </dl>
          <progress aria-label="Verified payment progress" max={total || 1} value={payment.paidAmount} />
          {payment.mode && !booking.checkout?.expired && booking.status !== 'cancelled' && payment.remainingAmount > 0 && (
            <button className="traveller-button" type="button" onClick={() => openPayment(bookingId)}>
              {payment.status === 'pending' ? 'Check pending payment' : booking.checkout && payment.paidAmount > 0 ? 'Pay remaining balance' : 'Continue payment'}
            </button>
          )}
          {booking.checkout?.expired && <p>Your payment hold expired. Contact support if you already transferred money.</p>}
          {tourism && ['confirmed', 'completed'].includes(booking.status) && payment.transfers?.some((entry) => entry.status === 'approved') &&
            <button type="button" className="traveller-button traveller-button-secondary" disabled={!!downloading} onClick={() => download()}>
              {downloading === 'confirmation' ? 'Downloading…' : 'Download booking confirmation (PDF)'}
            </button>}
          {receiptError && <p role="alert">{receiptError}</p>}
          <h3>Transfer history</h3>
          {!payments.length && <p>No transfer submitted yet.</p>}
          {!!payments.length && <ul className="traveller-transfers">{payments.map((transfer) => (
            <li key={transfer.id} id={`receipt-${transfer.id}`}>
              <strong>{formatINR(transfer.amountPaise / 100)} · {transfer.method === 'bank' ? 'Bank transfer' : 'UPI'}</strong>
              <span>{transfer.status === 'approved' ? 'Verified' : transfer.status === 'pending' ? 'Awaiting verification' : 'Rejected'} · {formatDate(transfer.reviewedAt || transfer.submittedAt)}</span>
              <span>UTR {transfer.reference}</span>
              {transfer.reason && <span>{transfer.reason}</span>}
              {transfer.status === 'approved' && <button className="traveller-button traveller-button-secondary" type="button" disabled={downloading !== null} onClick={() => download(transfer)}>
                {downloading === transfer.id ? 'Downloading…' : 'Download receipt'}
              </button>}
            </li>
          ))}</ul>}
        </section>}

        {section === 'overview' && <section className="traveller-card">
          <h2>Trip at a glance</h2>
          <DetailsList entries={[
            ['Arrival date', formatDate(booking.travelDate)], ['Destination', 'Gaya Ji, Bihar'],
            [trip.pickupPoint ? 'Pickup point' : 'Proposed pickup point', trip.pickupPoint || DEFAULT_PICKUP],
            ['Pickup time', trip.pickupTime], ['Booked by', traveller.name],
            ['Mobile', traveller.mobile], ['Email', traveller.email],
          ]} />
          {trip.operatorNote && <p className="traveller-note">{trip.operatorNote}</p>}
          <h3>What your package includes</h3>
          <ul>{plan?.features.map(({ label }) => <li key={label}>{label}</li>)}</ul>
        </section>}

        {section === 'itinerary' && <section className="traveller-card">
          <h2>Day-by-day itinerary</h2>
          <ol className="traveller-itinerary">
            <li><h3>Day 1 · {formatDate(booking.travelDate)}</h3>
              {!trip.dayOne && <small className="traveller-area">Suggested plan</small>}
              <p>{trip.dayOne || 'Arrive in Gaya, meet your coordinator at the agreed pickup point, and check in. Allow time for the Pind Daan briefing and a Vishnupad area visit if your arrival allows.'}</p></li>
            <li><h3>Day 2 · {formatDate(proposedDayTwo)}</h3>
              {!trip.dayTwo && <small className="traveller-area">Suggested plan</small>}
              <p>{trip.dayTwo || 'Meet Panda Ji for Pind Daan at the confirmed time and location. If time permits, visit nearby sites in Gaya or Bodh Gaya before departure arrangements.'}</p></li>
          </ol>
          <TripPhoto src="/assets/images/gaya-falgu-river.jpg" imageKey="trip-ritual.jpg" name="Falgu River, Gaya" icon="fa-om" />
          <h3>Pind Daan arrangements</h3>
          <DetailsList entries={[[ 'Panda Ji', trip.priestName ], ['Meeting point', trip.ritualMeetingPoint], ['Ritual time', trip.ritualTime]]} />
          <ol>
            <li>Meet Panda Ji and confirm the details and samagri needed for your family’s rites.</li>
            <li>Follow Panda Ji’s guidance for tarpan and the pind offerings. Falgu River, Vishnupad and Akshayavat are possible ritual stops.</li>
            <li>Confirm the sequence, timings and any separate charges with Panda Ji before arrival.</li>
          </ol>
          <a href="https://tourism.bihar.gov.in/en/destinations/gaya/vishnupad-temple" target="_blank" rel="noreferrer">Vishnupad Temple guide</a>
        </section>}

        {section === 'hotel' && <section className="traveller-card">
          <h2>Hotel stay</h2>
          {trip.hotelName ? <>
            <PlaceCard item={{ ...hotel, name: trip.hotelName, address: trip.hotelAddress, photo: trip.hotelPhotoUrl || hotel?.photo,
              imageKey: trip.hotelPhotoUrl ? undefined : hotel?.imageKey,
              credit: trip.hotelPhotoUrl ? undefined : hotel?.credit || (hotel && 'Hotel gallery'),
              url: hotel?.url }} icon="fa-bed" linkLabel="View hotel gallery" />
            <DetailsList entries={[[ 'Address', trip.hotelAddress ], ['Reservation reference', trip.hotelBookingRef]]} />
          </> : <>
            <p>Your hotel assignment is pending. These are options the team can discuss with you.</p>
            <div className="traveller-place-grid">{hotelOptions(booking.package.type).map((item) =>
              <PlaceCard key={item.name} item={{ ...item, credit: item.credit || 'Hotel gallery' }} icon="fa-bed" linkLabel="View hotel gallery" />)}</div>
          </>}
        </section>}

        {section === 'cab' && <section className="traveller-card">
          <h2>Cab &amp; pickup</h2>
          <figure className="traveller-cab-photo">
            <TripPhoto key={trip.cabPhotoUrl} src={trip.cabPhotoUrl || CAB_EXAMPLE.photo} imageKey={trip.cabPhotoUrl ? undefined : CAB_EXAMPLE.imageKey}
              name={trip.cabPhotoUrl ? trip.cabType || 'Your assigned transport' : 'Toyota Innova Crysta, an example of an MPV'} icon="fa-car" />
            {!trip.cabPhotoUrl && <figcaption>
              Example vehicle · <a href={CAB_EXAMPLE.url} target="_blank" rel="noreferrer">Abhishekptlbbk</a>
              {' · '}<a href={CAB_EXAMPLE.license} target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
            </figcaption>}
          </figure>
          <DetailsList entries={[
            [trip.pickupPoint ? 'Pickup point' : 'Suggested pickup point', trip.pickupPoint || DEFAULT_PICKUP],
            ['Pickup time (IST)', trip.pickupTime],
            ['Cab type', trip.cabType], ['Driver', trip.driverName], ['Driver mobile', trip.driverPhone],
            ['Vehicle number', trip.vehicleNumber],
          ]} />
          {!trip.cabType && <>
            <h3>Vehicle options for your group</h3>
            <ul>{cabOptions(booking.package.type, booking.peopleCount).map((type) => <li key={type}>{type}</li>)}</ul>
          </>}
          {!trip.pickupTime && <p>Share your arrival time and train details with the team to coordinate the pickup.</p>}
          <a href={TRANSPORT_GUIDE} target="_blank" rel="noreferrer">Gaya Ji travel and transport guide</a>
        </section>}

        {section === 'sightseeing' && <section className="traveller-card">
          <h2>Sightseeing</h2>
          {savedStops.length > 0 && <>
            <h3>Stops in your itinerary</h3>
            <div className="traveller-place-grid">{savedStops.map((item, index) =>
              <PlaceCard key={index} item={item} icon="fa-map-marker-alt" linkLabel="Destination guide" />)}</div>
          </>}
          <h3>Optional places to visit</h3>
          <p>Confirm timings and any extra transport or entry costs with your coordinator.</p>
          {['Gaya', 'Bodh Gaya'].map((area) => {
            const places = suggestedPlaces.filter((place) => place.area === area)
            return places.length > 0 && <div className="traveller-place-group" key={area}>
              <h4>{area}</h4>
              <div className="traveller-place-grid">{places.map((item) =>
                <PlaceCard key={item.name} item={item} icon="fa-map-marker-alt" linkLabel="Destination guide" />)}</div>
            </div>
          })}
        </section>}

        {section === 'overview' && <section className="traveller-card">
          <h2>Before you travel</h2>
          <ul>
            <li>Keep your booking reference, government ID and train ticket handy.</li>
            <li>Confirm pickup time, hotel check-in and the Pind Daan meeting point.</li>
            <li>Tell the team about mobility needs or dietary requirements.</li>
            <li>Keep your UTR and verified payment receipt.</li>
          </ul>
          <Link to="/#contact">Contact MokshaYatra</Link>
        </section>}
      </div>
    </main>
  )
}
