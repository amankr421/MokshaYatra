import React, { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useBooking } from '../context/BookingContext'
import SiteImage from '../components/common/SiteImage'
import { formatDate, formatINR } from '../utils/adminHelpers'
import { CAB_EXAMPLE, cabOptions, DEFAULT_PICKUP, findHotel, hotelOptions, PACKAGE_DETAILS, PLACES_TO_VISIT, TRANSPORT_GUIDE } from '../utils/travelGuide'
import { acceptTourPrice } from '../tourism/api'
import { useTourismCatalog } from '../tourism/catalog'
import { BookingActions, BookingDocuments, DashboardState, Icon, PaymentSummary, Status, TripImage, dashboardLink, remaining, tripDate,
  tripLink, tripTitle, useCustomerTrip } from '../components/booking/CustomerDashboard'
import '../styles/traveller-dashboard.css'
import '../styles/customer-journeys.css'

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

const eventLabels = { requested: 'Request received', available: 'Availability approved', offer_pending: 'Revised price sent', offer_accepted: 'Revised price accepted', payment_requested: 'Payment requested', rejected: 'Unavailable', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled', contacted: 'Team contacted you', pending: 'Booking created' }
const baseTabs = [['overview', 'Overview', 'fa-compass'], ['itinerary', 'Itinerary', 'fa-map'], ['arrangements', 'Arrangements', 'fa-car'],
  ['payment', 'Payments', 'fa-wallet'], ['documents', 'Documents', 'fa-file-alt'], ['support', 'Support', 'fa-headset']]

function TripTimeline({ booking }) {
  const { payment, status } = booking
  const terminalLabel = status === 'cancelled' ? 'Cancelled' : booking.tourismStage === 'rejected' ? 'Unavailable' :
    booking.checkout?.expired ? 'Payment hold expired' : null
  const stopped = !!terminalLabel
  const fullyPaid = payment.paidAmount > 0 && remaining(booking) === 0
  const verified = payment.paidAmount > 0
  const steps = [
    [['requested', 'available', 'offer_pending'].includes(booking.tourismStage) || booking.tourismReference ? 'Request received' : 'Booked', true, formatDate(booking.createdAt)],
    [verified ? (fullyPaid ? 'Paid in full' : 'Advance verified') : 'Payment', verified,
      verified ? formatINR(payment.paidAmount) + ' verified' : payment.status === 'pending' ? 'Awaiting verification' :
        payment.mode && !stopped ? 'Awaiting transfer' : 'No transfer verified'],
    ['Confirmed', ['confirmed', 'completed'].includes(status), ['confirmed', 'completed'].includes(status) ? 'Booking confirmed' : ''],
    [terminalLabel || 'Completed', status === 'completed', ''],
  ]
  const current = stopped ? steps.length - 1 : status === 'completed' ? -1 : steps.findIndex(([, done]) => !done)
  return <ol className="journey-timeline" aria-label="Booking progress">{steps.map(([label, done, note], index) =>
    <li key={label} data-done={done} data-terminal={stopped && index === steps.length - 1} aria-current={index === current ? 'step' : undefined}>
      <span className="journey-step-dot">{done ? <Icon name="fa-check" /> : stopped && index === steps.length - 1 ? <Icon name="fa-times" /> : index + 1}</span>
      <strong>{label}</strong>{note && <small>{note}</small>}
    </li>)}</ol>
}

function TourismArrangements({ booking }) {
  const { trip = {}, tourismTravel: travel = {}, tourismPricing: pricing = {} } = booking
  const selected = pricing.selections || []
  const vehicle = selected.find((service) => service.kind === 'vehicle')
  const vehicleName = vehicle?.label.replace(/ upgrade$/i, '') || trip.cabType ||
    ({ sedan: 'Private AC sedan', 'vehicle-mpv': 'Family MPV', 'vehicle-suv': 'Premium SUV' }[pricing.baseVehicle])
  const inclusions = (pricing.inclusions || []).filter((line) => !vehicle || !/\b(?:sedan|private ac cab)\b/i.test(line))
  const imported = pricing.journey && !selected.length
  return <section className="traveller-card journey-section">
    <h2>Travel arrangements</h2>
    <DetailsList entries={[
      ['Pickup', travel.pickup || trip.pickupPoint], ['Drop-off', travel.drop], ['Vehicle', vehicleName], ['Pickup time (IST)', trip.pickupTime],
      ...selected.filter((service) => service.kind !== 'vehicle').map((service) => [
        ({ hotel: 'Hotel', guide: 'Guide', meal: 'Meal', airport: 'Airport transfer', other: 'Add-on', sightseeing: 'Sightseeing' })[service.kind] || 'Service',
        service.label + (service.kind === 'hotel' ? ' · ' + service.rooms + ' room(s), ' + service.nights + ' night(s)' : ''),
      ]),
      ...[['Hotel reservation', trip.hotelName], ['Driver', trip.driverName], ['Dietary needs', travel.dietary]].filter(([, value]) => !!value),
    ]} />
    {!imported && !!inclusions.length && <><h3>Included in your trip</h3><ul>{inclusions.map((line, index) => <li key={index}>{line}</li>)}</ul></>}
    {imported && <><h3>Agreed arrangements</h3><p className="tour-preserve-lines">{pricing.journey}</p></>}
    {travel.notes && <p className="traveller-note">{travel.notes}</p>}
  </section>
}

function PriceBreakdown({ booking }) {
  const pricing = booking.tourismPricing
  if (!pricing?.items?.length) return null
  const currentTotal = Math.round(booking.package.price * 100)
  return <section className="traveller-card journey-section"><h2>Itemized price</h2>
    <dl className="traveller-details">{pricing.items.map((line, index) => <div key={index}><dt>{line.label}{line.quantity > 1 ? ' × ' + line.quantity : ''}</dt><dd>{formatINR(line.amountPaise / 100)}</dd></div>)}
      <div><dt>Booking total</dt><dd>{formatINR(booking.package.price)}</dd></div>
    </dl>
    {currentTotal !== pricing.totalPaise && <p>The line items are from your original estimate. The booking total reflects the accepted revision.</p>}
    {(pricing.exclusions?.length > 0 || pricing.terms) && <details className="journey-disclosure"><summary>Terms and exclusions</summary>
      {!!pricing.exclusions?.length && <ul>{pricing.exclusions.map((line, index) => <li key={index}>{line}</li>)}</ul>}{pricing.terms && <p>{pricing.terms}</p>}
    </details>}
  </section>
}

export default function TravellerBooking() {
  const { bookingId } = useParams()
  const navigate = useNavigate()
  const { getToken, logout } = useAuth()
  const { bookingRevision } = useBooking()
  const token = getToken()
  const detail = useCustomerTrip(bookingId, token, bookingRevision, logout)
  const booking = detail.data
  const catalog = useTourismCatalog()
  const [actionError, setActionError] = useState('')
  const [bookingNotice, setBookingNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [searchParams] = useSearchParams()
  const { hash } = useLocation()
  const tourism = booking?.service === 'tourism'
  const pilgrimageTabs = [['hotel', 'Hotel', 'fa-bed'], ['cab', 'Cab & pickup', 'fa-car'], ['sightseeing', 'Sightseeing', 'fa-map-marked-alt']]
  const tabs = tourism ? baseTabs : [...baseTabs.filter(([id]) => id !== 'arrangements'), ...pilgrimageTabs]
  const requested = searchParams.get('section')
  const section = hash.startsWith('#receipt-') ? 'documents' : tabs.some(([id]) => id === requested) ? requested : 'overview'

  useEffect(() => {
    if (!booking || !hash.startsWith('#receipt-')) return
    const target = document.getElementById(hash.slice(1))
    target?.scrollIntoView({ block: 'center' })
    target?.focus({ preventScroll: true })
  }, [booking, hash])

  async function act(operation) {
    setBusy(true)
    setActionError('')
    try { await operation(); detail.refresh() }
    catch (error) { setActionError(error.response?.data?.message || 'Could not update this booking. Please try again.') }
    finally { setBusy(false) }
  }

  if (!booking) return <main className="traveller-dashboard journey-booking">
    <Link to={dashboardLink('trips')} className="journey-text-link">Back to My Trips</Link>
    {detail.error ? <DashboardState title={detail.error} onRetry={detail.refresh} /> : <DashboardState loading title="Loading your trip" />}
  </main>

  const { trip = {}, traveller } = booking
  const plan = PACKAGE_DETAILS.find(({ key }) => key === booking.package.type)
  const hotel = findHotel(trip.hotelName)
  const savedStops = (trip.sightseeing || []).map((stop) => {
    const place = PLACES_TO_VISIT.find(({ name }) => name.toLowerCase() === stop.name.trim().toLowerCase())
    return { ...place, ...stop, photo: stop.photoUrl || place?.photo, imageKey: stop.photoUrl ? undefined : place?.imageKey, credit: stop.photoUrl ? undefined : place?.credit }
  })
  const suggestedPlaces = PLACES_TO_VISIT.filter(({ name }) => !savedStops.some((stop) => stop.name.toLowerCase() === name.toLowerCase()))
  const proposedDayTwo = Date.parse(booking.travelDate) + 86400000
  const activeOffer = tourism && booking.status === 'pending' && booking.tourismStage === 'offer_pending' && booking.tourismPriceOffer
  const activity = [...(booking.tourismActivity || []), ...(booking.statusHistory || [])].sort((a, b) => Date.parse(b.at || b.changedAt) - Date.parse(a.at || a.changedAt))

  return <main className="traveller-dashboard journey-booking">
    <Link to={dashboardLink('trips')} className="journey-text-link journey-back"><Icon name="fa-arrow-left" /> My Trips</Link>
    <header className="journey-booking-hero">
      <TripImage booking={booking} catalog={catalog} banner />
      <div className="journey-booking-title"><div>
        <span className="journey-type">{tourism ? 'Tourism booking' : 'Pind Daan booking'}</span>
        <h1>{tripTitle(booking)}</h1>
        <p><Icon name="fa-calendar-alt" /> {tripDate(booking)} · {booking.peopleCount} {booking.peopleCount === 1 ? 'traveller' : 'travellers'}</p>
        <p className="journey-reference">{bookingId}</p>
      </div><Status booking={booking} /></div>
    </header>
    <div className="traveller-actions journey-booking-actions">
      <BookingActions key={bookingId} booking={booking} onClosed={(_, action) => {
        if (action === 'delete') navigate(dashboardLink('trips'), { replace: true, state: { bookingNotice: 'Booking removed from My Trips.' } })
        else setBookingNotice('Booking request cancelled.')
      }} />
    </div>
    {bookingNotice && <p className="journey-booking-notice" role="status">{bookingNotice}</p>}
    <nav className="journey-booking-tabs" aria-label="Trip details">{tabs.map(([id, label, icon]) =>
      <Link key={id} to={tripLink(bookingId, id === 'overview' ? '' : id)} aria-current={section === id ? 'page' : undefined}>
        <Icon name={icon} /> {label}
      </Link>)}</nav>
    {activeOffer && <section className="journey-attention">
      <h2>Revised price offer</h2><p><strong>{formatINR(activeOffer.totalPaise / 100)}</strong></p>
      <p className="tour-preserve-lines">{activeOffer.reason}</p>
      <button type="button" className="traveller-button" disabled={busy} onClick={() => act(() => acceptTourPrice(bookingId, activeOffer.revision, token))}>Accept revised total</button>
    </section>}
    {actionError && <p role="alert">{actionError}</p>}
    {section === 'overview' && <>
      <TripTimeline booking={booking} />
      <div className="journey-detail-grid">
        <PaymentSummary booking={booking} />
        <section className="traveller-card journey-section"><h2>Lead traveller</h2>
          <DetailsList entries={[[ 'Name', traveller?.name ], ['Travellers', booking.peopleCount], ['Mobile', traveller?.mobile], ['Email', traveller?.email]]} />
          {trip.operatorNote && <p className="traveller-note">{trip.operatorNote}</p>}
          {!tourism && !!plan?.features.length && <><h3>Package includes</h3><ul>{plan.features.map(({ label }) => <li key={label}>{label}</li>)}</ul></>}
        </section>
      </div>
      <div className="journey-detail-shortcuts">
        {[[ 'itinerary', 'Your itinerary', 'Day-by-day plan', 'fa-map' ], [tourism ? 'arrangements' : 'cab', 'Travel arrangements', 'Pickup and transport', 'fa-car'],
          ['documents', 'Booking documents', 'Confirmation and receipts', 'fa-file-alt'], ['support', 'Need help?', 'Contact the MokshaYatra team', 'fa-headset']].map(([id, label, description, icon]) =>
          <Link key={id} to={tripLink(bookingId, id)}><span className="journey-slot"><Icon name={icon} /></span><span><strong>{label}</strong><small>{description}</small></span><Icon name="fa-chevron-right" /></Link>)}
      </div>
      {!!activity.length && <details className="traveller-card journey-disclosure"><summary>Booking activity</summary>
        <ul>{activity.map((event, index) => <li key={index}>{eventLabels[event.stage || event.status] || event.stage || event.status} · {formatDate(event.at || event.changedAt)}</li>)}</ul>
      </details>}
    </>}
    {section === 'payment' && <div className="journey-detail-grid"><PaymentSummary booking={booking} /><PriceBreakdown booking={booking} />
      <section className="traveller-card journey-section"><h2>Transfers and receipts</h2><BookingDocuments booking={booking} token={token} showHistory={false} /></section>
    </div>}
    {section === 'documents' && <section className="traveller-card journey-section"><h2>Booking documents</h2><BookingDocuments booking={booking} token={token} /></section>}
    {section === 'support' && <section className="traveller-card journey-section"><h2>Help with this trip</h2>
      <p>Share booking reference <strong className="journey-reference">{bookingId}</strong> when contacting our team.</p>
      <div className="traveller-actions"><Link className="traveller-button" to={dashboardLink('support', { booking: bookingId })}>Message the team</Link>
        <Link className="traveller-button traveller-button-secondary" to="/booking-policy">Changes and cancellation policy</Link>
      </div>
    </section>}
    {tourism && section === 'arrangements' && <TourismArrangements booking={booking} />}
    {tourism && section === 'itinerary' && <section className="traveller-card journey-section">
      <h2>Day-by-day itinerary</h2>
      {booking.tourismPricing?.itinerary?.length ? <ol className="journey-itinerary">{booking.tourismPricing.itinerary.map((day, index) => <li key={index}>
        <span className="journey-slot">{index + 1}</span><div><h3>{day.title}</h3><p>{day.text}</p></div>
      </li>)}</ol> : booking.tourismPricing?.journey ? <p className="tour-preserve-lines">{booking.tourismPricing.journey}</p> :
        <p>Your itinerary will appear here once arrangements have been shared.</p>}
    </section>}
    {!tourism && <>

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
    </>}
  </main>
}
