import React, { useEffect, useRef } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { formatINR } from '../utils/adminHelpers'
import { destinationPath, packagePath, useTourismCatalog } from './catalog'
import { DestinationCard, PackageCard, PhotoAttribution, TourHero } from './visuals'
import { useTourismSeo } from './seo'
import CustomTripPlanner from './CustomTripPlanner'
import { CompareTours, StandardTour, TourActions, useStandardTours } from './HybridBooking'
import '../styles/tourism-hybrid.css'

const title = 'Gaya & Bodh Gaya travel packages'
const description = 'Private sightseeing and Buddhist pilgrimage, with a trip plan and an itemized quote before you pay.'
const stopLabel = (id, known) => known.get(id)?.title || id.split('-').map((word) => word[0].toUpperCase() + word.slice(1)).join(' ')
function PackageOptions({ item, photo, standard }) {
  return <div className="hybrid-package"><PackageCard item={item} photo={photo} /><TourActions item={item} enabled={standard.packages?.find((pack) => pack.id === item.id)?.standard.enabled} /></div>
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
        <div className="tour-grid">{packages.map((item) => <PackageOptions key={item.id} item={item} standard={standard}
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
  const standardEnabled = standard.packages?.find((pack) => pack.id === item.id)?.standard.enabled
  const isCustom = item.quoteOnly || hash === '#request-quote' || standardEnabled === false
  useEffect(() => {
    if (hash === '#request-quote' || hash === '#book-tour') request.current?.scrollIntoView({ block: 'start' })
  }, [hash, item.id])
  useTourismSeo({ title: item.title, description: item.summary, path: packagePath(item.id), photo: photo?.src })

  return <main className="tourism-page hybrid-package-details">
    <TourHero split portrait={item.image === 'great-buddha-statue'} title={item.title} kicker={`${item.duration} · Private sightseeing`} description={item.summary} photo={photo}
      trail={{ to: '/travel-packages', label: 'Travel packages' }}>
      <TourActions item={item} inline enabled={standardEnabled} />
    </TourHero>
    <div className="tour-width">
      <section className="tour-section">
        <h2>Your itinerary</h2>
        <div className="tour-two-column">
          <ol className="tour-itinerary">
            {item.days.map((day, index) => <li key={day.title}>
              <p className="tour-kicker">{item.duration === 'Flexible' ? 'Flexible plan' : `Day ${index + 1}`}</p>
              <h3>{day.title}</h3><p>{day.text}</p>
              <div className="tour-actions hybrid-itinerary-stops">{day.stops.map((id) =>
                known.has(id) ? <Link key={id} to={destinationPath(id)}>{stopLabel(id, known)} ↗</Link> : <span key={id}>{stopLabel(id, known)}</span>)}</div>
              {!!day.alternatives?.length && <p><strong>Alternative stops</strong> · {day.alternatives.map((id) => stopLabel(id, known)).join(', ')}</p>}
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
        {!item.quoteOnly && standardEnabled === true && <nav className="hybrid-mode" aria-label="Booking options">
          <Link to="#book-tour" aria-current={!isCustom ? 'true' : undefined}>Book Now</Link>
          <Link to="#request-quote" aria-current={isCustom ? 'true' : undefined}>Customize Your Trip</Link>
        </nav>}
        {!item.quoteOnly && <div hidden={isCustom}><StandardTour item={item} options={standard} photo={photo} /></div>}
        <div hidden={!isCustom}><CustomTripPlanner item={item} destinations={catalog.destinations} standard={standard} /></div>
      </section>
      <section className="tour-section"><h2>Other travel options</h2>
        <div className="tour-grid">{related.slice(0, 3).map((tour) => <PackageOptions key={tour.id} item={tour} standard={standard} photo={known.get(tour.image)?.photos[0]} />)}</div>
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
