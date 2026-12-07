import React, { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { formatINR } from '../utils/adminHelpers'
import { destinationPath, packagePath, useTourismCatalog } from './catalog'
import { DestinationCard, PackageCard, PhotoAttribution, TourHero } from './visuals'
import { useTourismSeo } from './seo'
import { requestQuote } from './api'
import { CompareTours, StandardTour, TourActions, useStandardTours } from './HybridBooking'
import '../styles/tourism-hybrid.css'

const title = 'Gaya & Bodh Gaya travel packages'
const description = 'Private sightseeing and Buddhist pilgrimage, with a trip plan and an itemized quote before you pay.'
const options = {
  transport: ['Sedan', 'SUV', 'Larger group vehicle', 'No transport required'],
  accommodation: ['No hotel required', 'Budget', 'Standard', 'Premium'],
  guide: ['Not required', 'Requested'],
}
const locations = ['Gaya International Airport', 'Gaya Junction Railway Station', 'Hotel']

function FieldOptions({ name, label }) {
  return <label>{label}<select name={name}>{options[name].map((choice) => <option key={choice}>{choice}</option>)}</select></label>
}

function QuoteForm({ item, destinations }) {
  const { currentUser, getToken, loading } = useAuth()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const hubs = useId()
  const requestKey = useRef(null)
  const redirect = packagePath(item.id) + '#request-quote'
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const fields = Object.fromEntries(form)
    fields.destinations = form.getAll('destinations')
    fields.meals = form.has('meals')
    for (const key of ['children', 'adults', 'duration']) fields[key] = Number(fields[key])
    setBusy(true); setError('')
    requestKey.current ||= crypto.randomUUID()
    try { setResult(await requestQuote({ ...fields, requestKey: requestKey.current, packageId: item.id }, getToken())) }
    catch (e) { setError(e.response?.data?.message || 'Could not send your enquiry. Please try again.') }
    finally { setBusy(false) }
  }

  return <section className="hybrid-request-panel">
    <div className="tour-heading"><h2>Customize Your Trip</h2><p>Tell us who’s travelling and what you’d like arranged.</p></div>
    {result ? <div className="tour-form">
      <p className="tour-success" role="status">Enquiry received. Reference <strong>{result.reference}</strong>.</p>
      <Link className="tour-button" to="/dashboard#my-tours">View my tourism enquiries</Link>
    </div> : loading ? <p role="status">Checking your account…</p> : !currentUser ? <div className="tour-form">
      <p>Sign in to request your quotation and keep it in your account.</p>
      <div className="tour-actions"><Link className="tour-button" to="/login" state={{ returnTo: redirect }}>Sign in to request a quote</Link></div>
    </div> : <form className="tour-form" onSubmit={submit}>
      <div className="tour-form-grid">
        <label>Name<input value={`${currentUser.firstName} ${currentUser.lastName}`} readOnly autoComplete="name" /></label>
        <label>Email<input value={currentUser.email} readOnly type="email" autoComplete="email" /></label>
        <label>Mobile number<input name="phone" type="tel" defaultValue={currentUser.phone} maxLength={28} autoComplete="tel" required /></label>
        <label>Selected package<input value={item.title} readOnly /></label>
        <label>Preferred travel date<input type="date" name="date" min={localDate} required /></label>
        <label>Travel duration (days)<input name="duration" type="number" min="1" max="14" defaultValue={parseInt(item.duration) || 1} required /></label>
        <label>Adults<input name="adults" type="number" min="1" max="40" defaultValue="1" required /></label>
        <label>Children<input name="children" type="number" min="0" max="30" defaultValue="0" required /></label>
        <label>Pickup location<input name="pickup" list={hubs} maxLength={180} placeholder="Airport, station, hotel or another address" required /></label>
        <label>Drop location<input name="drop" list={hubs} maxLength={180} placeholder="Airport, station, hotel or another address" required /></label>
        <datalist id={hubs}>{locations.map((label) => <option key={label} value={label} />)}</datalist>
        <FieldOptions name="transport" label="Transportation" />
        <FieldOptions name="accommodation" label="Hotel preference" />
        <FieldOptions name="guide" label="Guide requirement" />
        <label>Preferred guide language<input name="language" maxLength={100} placeholder="Optional" /></label>
        <label>Estimated total budget<input name="budget" maxLength={150} placeholder="Optional, include currency" /></label>
        <label className="tour-check"><input name="meals" type="checkbox" />Include meals as an optional paid service in my quote</label>
      </div>
      {item.id === 'customized-private-tour' && <fieldset className="tour-form-grid">
        <legend>Destinations you want to visit</legend>
        {destinations.map((place) => <label key={place.id} className="tour-check">
          <input type="checkbox" name="destinations" value={place.id} />{place.title}
        </label>)}
      </fieldset>}
      <label>Special requirements<textarea name="special" rows={4} maxLength={1800} placeholder="Accessibility needs, luggage or anything that affects your itinerary" /></label>
      {error && <p className="tour-error" role="alert">{error}</p>}
      <div className="tour-actions"><button className="tour-button" disabled={busy} type="submit">{busy ? 'Sending…' : 'Send quote request'}</button></div>
    </form>}
  </section>
}

function PackageOptions({ item, photo }) {
  return <div className="hybrid-package"><PackageCard item={item} photo={photo} /><TourActions item={item} /></div>
}

function Packages({ catalog, standard }) {
  const { destinations, packages, customTour } = catalog
  const photo = destinations.find((item) => item.id === 'royal-bhutan-monastery')?.photos[0]
  useTourismSeo({ title, description, path: '/travel-packages', photo: photo?.src })
  return <main className="tourism-page">
    <TourHero split title={title} kicker="Private tours · Gaya district" description={description} photo={photo}>
      <a className="tour-button" href="#compare-tours">Compare itineraries ↓</a>
    </TourHero>
    <div className="tour-width">
      <section className="tour-section" id="choose-tour">
        <div className="tour-heading"><h2>Choose an itinerary</h2><Link className="tour-arrow" to="/destinations">Explore destinations ↗</Link></div>
        <div className="tour-grid">{packages.map((item) => <PackageOptions key={item.id} item={item}
          photo={destinations.find((place) => place.id === item.image)?.photos[0]} />)}</div>
      </section>
      <CompareTours options={standard} destinations={destinations} />
      {customTour && <section className="tour-section tour-custom-cta"><div><h2>Customize Your Trip</h2>
        <p>Choose your stops, pickup and preferred pace. We’ll prepare a private itinerary and quote.</p></div>
        <Link className="tour-button" to={packagePath(customTour.id)}>Plan a custom trip ↗</Link></section>}
      <section className="tour-section tour-two-column">
        <h2>Travelling for Pind Daan?</h2>
        <div className="tour-prose"><p>See the separate MokshaYatra pilgrimage packages for ritual arrangements.</p>
          <Link className="tour-button tour-button-outline" to="/#packages">Pind Daan packages</Link></div>
      </section>
    </div>
  </main>
}

function PackageDetails({ item, catalog, standard }) {
  const known = new Map(catalog.destinations.map((place) => [place.id, place]))
  const photo = known.get(item.image)?.photos[0]
  const stops = [...new Set(item.days.flatMap((day) => day.stops))].map((id) => known.get(id)).filter(Boolean)
  const related = catalog.packages.filter((tour) => tour.id !== item.id)
  const { hash } = useLocation()
  const request = useRef(null)
  const isCustom = item.quoteOnly || hash === '#request-quote'
  useEffect(() => {
    if (hash === '#request-quote' || hash === '#book-tour') request.current?.scrollIntoView({ block: 'start' })
  }, [hash, item.id])
  useTourismSeo({ title: item.title, description: item.summary, path: packagePath(item.id), photo: photo?.src })

  return <main className="tourism-page hybrid-package-details">
    <TourHero split portrait={item.image === 'great-buddha-statue'} title={item.title} kicker={`${item.duration} · Private sightseeing`} description={item.summary} photo={photo}
      trail={{ to: '/travel-packages', label: 'Travel packages' }}>
      <TourActions item={item} inline />
    </TourHero>
    <div className="tour-width">
      <section className="tour-section">
        <h2>Your itinerary</h2>
        <div className="tour-two-column">
          <ol className="tour-itinerary">
            {item.days.map((day, index) => <li key={day.title}>
              <p className="tour-kicker">{item.duration === 'Flexible' ? 'Flexible plan' : `Day ${index + 1}`}</p>
              <h3>{day.title}</h3><p>{day.text}</p>
              <div className="tour-actions hybrid-itinerary-stops">{day.stops.filter((id) => known.has(id)).map((id) =>
                <Link key={id} to={destinationPath(id)}>{known.get(id).title} ↗</Link>)}</div>
            </li>)}
          </ol>
          <dl className="tour-facts">
            {[
              ['Duration', item.duration], ['Suitable for', item.travellers.join(', ')], ['Pickup & drop', item.pickup],
              ['Transportation', item.transport], ['Accommodation', item.accommodation], ['Guide', item.guide],
              ...(item.pricePaise ? [['Starting price', formatINR(item.pricePaise / 100) + ' per group']] : []),
            ].filter(([, detail]) => detail).map(([label, detail]) => <div key={label}><dt>{label}</dt><dd>{detail}</dd></div>)}
          </dl>
        </div>
        <PhotoAttribution photo={photo} />
      </section>
      {stops.length > 0 && <section className="tour-section">
        <div className="tour-heading"><h2>Places on this itinerary</h2><p>Some stops are alternatives. Your quote confirms the route.</p></div>
        <div className="tour-grid hybrid-stop-grid">{stops.map((place) => <DestinationCard key={place.id} item={place} />)}</div>
      </section>}
      <section className="tour-section"><h2>What to know</h2>
        <div className="tour-prose hybrid-inclusions">
          <div><h3>Included</h3><ul>{item.inclusions.map((value) => <li key={value}>{value}</li>)}</ul></div>
          {item.extras?.length > 0 && <div><h3>Optional paid services</h3><ul>{item.extras.map((value) => <li key={value}>{value}</li>)}</ul></div>}
          <div><h3>Not included</h3><ul>{item.exclusions.map((value) => <li key={value}>{value}</li>)}</ul></div>
        </div>
        <p className="tour-prose">{item.guidelines}</p>
      </section>
      <section className="tour-section hybrid-request" ref={request} id={isCustom ? 'request-quote' : 'book-tour'}>
        {!item.quoteOnly && <nav className="hybrid-mode" aria-label="Booking options">
          <Link to="#book-tour" aria-current={!isCustom ? 'true' : undefined}>Book Now</Link>
          <Link to="#request-quote" aria-current={isCustom ? 'true' : undefined}>Customize Your Trip</Link>
        </nav>}
        {!item.quoteOnly && <div hidden={isCustom}><StandardTour item={item} options={standard} photo={photo} /></div>}
        <div hidden={!isCustom}><QuoteForm item={item} destinations={catalog.destinations} /></div>
      </section>
      <section className="tour-section"><h2>Other travel options</h2>
        <div className="tour-grid">{related.slice(0, 3).map((tour) => <PackageOptions key={tour.id} item={tour} photo={known.get(tour.image)?.photos[0]} />)}</div>
      </section>
    </div>
  </main>
}

export default function TravelPackages() {
  const catalog = useTourismCatalog()
  const standard = useStandardTours()
  const { slug } = useParams()
  if (!slug) return <Packages catalog={catalog} standard={standard} />
  const item = catalog.customTour?.id === slug ? catalog.customTour : catalog.packages.find((entry) => entry.id === slug)
  return item ? <PackageDetails key={item.id} item={item} catalog={catalog} standard={standard} /> : <main className="site-info-page">
    <h1>Travel package unavailable</h1><Link to="/travel-packages">See available itineraries</Link>
  </main>
}
