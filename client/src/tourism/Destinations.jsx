import React, { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { areas, categories, destinationPath, findDestinations, useTourismCatalog } from './catalog'
import { DestinationCard, DestinationMap, DestinationSearch, PackageCard, PhotoAttribution, PhotoCreditsLink, ShareDestination, TourGallery, TourHero, TourPhoto } from './visuals'
import { useTourismSeo } from './seo'

const title = 'Explore Gaya Ji & Bodh Gaya'
const description = 'Discover Gaya Ji’s sacred riverbanks and the temples, monasteries and heritage of Bodh Gaya.'
const tourismPath = '/travel-packages'
const hotels = {
  'Gaya Ji': [
    { name: 'Hotel Ajatshatru', address: 'Station Road, opposite Gaya Junction, Gaya, Bihar', category: 'City hotel', website: 'https://www.bstdc.bihar.gov.in/bodhgaya_hotels.htm' },
  ],
  'Bodh Gaya': [
    { name: 'Hyatt Place Bodh Gaya', address: 'Katorwa Road, Bodh Gaya 824231', category: 'Full-service hotel', detail: 'On-site restaurant, fitness centre and self-parking.', website: 'https://www.hyatt.com/hyatt-place/en-US/gayzb-hyatt-place-bodh-gaya' },
    { name: 'Marasa Sarovar Premiere', address: 'Newtapur, Bodh Gaya 824231', category: 'Resort hotel', detail: 'Courtyard, outdoor pool and on-site dining.', website: 'https://www.marasaindia.com/marasa-sarovar-hotel-in-bodhgaya/gallery.html', gallery: true },
  ],
}

function PackageLinks({ destinations, packages }) {
  return <div className="tour-grid">{packages.map((item) => <PackageCard key={item.id} item={item}
    photo={destinations.find((place) => place.id === item.image)?.photos[0]} />)}</div>
}

function Directory({ catalog }) {
  const { destinations, packages } = catalog
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('q') || '')
  const [area, setArea] = useState(areas.includes(searchParams.get('location')) ? searchParams.get('location') : '')
  const [category, setCategory] = useState('')
  const hero = destinations.find((item) => item.id === 'mahabodhi-temple')?.photos[0]
  const visible = findDestinations(destinations, query).filter((item) =>
    (!area || item.area === area) && (!category || item.category === category))
  const popular = ['vishnupad-temple', 'great-buddha-statue', 'royal-bhutan-monastery']
    .map((id) => destinations.find((item) => item.id === id)).filter(Boolean)
  useTourismSeo({ title, description, path: '/destinations', photo: hero?.src })
  return <main className="tourism-page">
    <TourHero title={title} kicker="Gaya district · Bihar" description={description} photo={hero}>
      <a className="tour-button" href="#destination-directory">Find a place to visit ↓</a>
    </TourHero>
    <div className="tour-width">
      {!query && !area && !category && popular.length > 0 && <section className="tour-section">
        <div className="tour-heading"><h2>Start here</h2><p>Three landmarks to anchor a first visit.</p></div>
        <div className="tour-grid tour-featured-grid">{popular.map((item) => <DestinationCard key={item.id} item={item} />)}</div>
      </section>}
      <section className="tour-section" id="destination-directory">
        <div className="tour-heading"><h2>Destination directory</h2></div>
        <div className="tour-filter">
          <DestinationSearch items={visible.length ? visible : destinations} value={query} onChange={setQuery} />
          <div className="tour-selectors">
            <label>Location<select value={area} onChange={(event) => setArea(event.target.value)}>
              <option value="">Both locations</option>{areas.map((label) => <option key={label}>{label}</option>)}
            </select></label>
            <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>{categories.map((label) => <option key={label}>{label}</option>)}
            </select></label>
          </div>
        </div>
        <p className="tour-results" aria-live="polite">{visible.length} {visible.length === 1 ? 'destination' : 'destinations'}</p>
        {visible.length ? <div className="tour-grid">{visible.map((item) => <DestinationCard key={item.id} item={item} />)}</div>
          : <button className="tour-button tour-button-outline" type="button" onClick={() => { setQuery(''); setArea(''); setCategory('') }}>Clear filters</button>}
      </section>
      <section className="tour-section"><h2>Explore on a map</h2><DestinationMap items={visible.length ? visible : destinations} /></section>
      <section className="tour-section">
        <div className="tour-heading"><h2>Travel experiences</h2><Link className="tour-arrow" to={tourismPath}>All travel packages ↗</Link></div>
        <PackageLinks destinations={destinations} packages={packages.slice(0, 3)} />
        <PhotoCreditsLink />
      </section>
    </div>
  </main>
}

function NearbyStays({ item }) {
  const stays = item.hotels?.length ? item.hotels : hotels[item.area] || []
  return <section className="tour-section" id="stays">
    <div className="tour-heading"><h2>Nearby stays</h2><p>Contact each property to check availability.</p></div>
    <div className="tour-grid">{stays.map((stay) => <article className="tour-hotel" key={stay.name}>
      {stay.photo && <><TourPhoto photo={stay.photo} /><PhotoAttribution photo={stay.photo} destination={item.id} /></>}
      <p className="tour-kicker">{stay.category}</p><h3>{stay.name}</h3><p>{stay.address}</p>
      {stay.distance && <p>{stay.distance}</p>}
      {stay.detail && <p>{stay.detail}</p>}
      <div className="tour-actions">
        {stay.website && <a href={stay.website} target="_blank" rel="noreferrer">{stay.gallery ? 'Official hotel photos' : 'Hotel information'} ↗</a>}
      </div>
    </article>)}</div>
  </section>
}

function HowToReach({ item }) {
  const routes = [
    ['Gaya International Airport', item.transport?.airport],
    ['Gaya Junction', item.transport?.rail],
    [item.id === 'mahabodhi-temple' ? 'Gaya Bus Stand' : 'Bus connections', item.transport?.bus],
  ].filter(([, estimate]) => estimate)
  return <section className="tour-section" id="travel">
    <h2>How to reach</h2>
    <div className="tour-two-column">
      <div className="tour-prose">
        <dl className="tour-facts">
          {routes.map(([label, estimate]) => <div key={label}>
            <dt>{label}</dt><dd>{estimate}</dd>
          </div>)}
          <div><dt>Local taxis & autos</dt><dd>{item.transport?.local || `Ask for a drop-off near the entrance in ${item.area}.`}</dd></div>
          <div><dt>Road access</dt><dd>{item.transport?.road || item.accessibility || 'Confirm the last approach with your driver.'}</dd></div>
          <div><dt>Parking</dt><dd>{item.transport?.parking || 'Check local parking and drop-off restrictions before driving.'}</dd></div>
        </dl>
      </div>
      <DestinationMap item={item} />
    </div>
  </section>
}

function Destination({ item, catalog }) {
  const { destinations, packages } = catalog
  const known = new Map(destinations.map((entry) => [entry.id, entry]))
  const related = item.related?.length ? item.related.map((id) => known.get(id)).filter(Boolean)
    : destinations.filter((entry) => entry.id !== item.id && entry.area === item.area)
      .sort((a, b) => Number(b.category === item.category) - Number(a.category === item.category) || Number(b.featured) - Number(a.featured))
  const tours = packages.filter((tour) => tour.days.some((day) => day.stops.includes(item.id)))
  const facts = [
    ['Opening hours', item.hours || 'Confirm directly before visiting.'],
    ['Entry', item.fee || 'Check with the site or at the entrance.'],
    ['Best time', item.bestTime || 'Choose daylight and check site access for your travel date.'],
    ['Visit duration', item.visitDuration || 'Allow time for access, queues and the pace of your group.'],
    ['Photography', item.photography || 'Follow posted rules and ask before photographing people or interiors.'],
    ['Accessibility', item.accessibility || 'Confirm step-free access before visiting.'],
  ]
  useTourismSeo({ title: item.title, description: item.summary, path: destinationPath(item.id), photo: item.photos[0]?.src })
  return <main className="tourism-page">
    <TourHero title={item.title} kicker={`${item.area} · ${item.category}`} description={item.summary} photo={item.photos[0]}
      split={item.id === 'great-buddha-statue'} portrait={item.id === 'great-buddha-statue'}
      trail={{ to: '/destinations', label: 'Destinations' }}><ShareDestination title={item.title} /></TourHero>
    <nav className="tour-anchors" aria-label="On this page"><div className="tour-width">
      <a href="#overview">Overview</a><a href="#photos">Gallery</a><a href="#travel">How to reach</a>
      <a href="#stays">Nearby stays</a><a href="#nearby">Explore nearby</a>
    </div></nav>
    <div className="tour-width">
      <section className="tour-section" id="overview">
        <h2>History and significance</h2>
        <div className="tour-two-column">
          <div className="tour-prose">
            <p>{item.history}</p><h3>Things to do</h3>
            <ul>{item.activities.map((activity) => <li key={activity}>{activity}</li>)}</ul>
            <h3>Visitor guidelines</h3><p>{item.guidelines}</p>
          </div>
          <dl className="tour-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </div>
      </section>
      <TourGallery key={item.id} photos={item.photos} title={item.title} destination={item.id} />
      <HowToReach item={item} />
      <NearbyStays item={item} />
      <section id="nearby" className="tour-section">
        <h2>Explore nearby</h2>
        <div className="tour-grid">{related.slice(0, 3).map((entry) => <DestinationCard key={entry.id} item={entry} />)}</div>
      </section>
      {tours.length > 0 && <section className="tour-section">
        <div className="tour-heading"><h2>Travel packages with this stop</h2><Link className="tour-arrow" to={tourismPath}>All packages ↗</Link></div>
        <PackageLinks destinations={destinations} packages={tours.slice(0, 3)} />
      </section>}
    </div>
  </main>
}

export default function Destinations() {
  const catalog = useTourismCatalog()
  const { slug } = useParams()
  const [params] = useSearchParams()
  if (!slug) return <Directory key={params.toString()} catalog={catalog} />
  if (slug === 'photo-credits') return <PhotoCredits destinations={catalog.destinations} />
  const item = catalog.destinations.find((entry) => entry.id === slug)
  return item ? <Destination item={item} catalog={catalog} /> : <main className="site-info-page">
    <h1>Destination unavailable</h1><Link to="/destinations">Return to destinations</Link>
  </main>
}

function PhotoCredits({ destinations }) {
  useTourismSeo({ title: 'Photo credits', description: 'Photographers, source files and licenses for the MokshaYatra tourism galleries.', path: '/destinations/photo-credits' })
  return <main className="tourism-page tour-credits"><div className="tour-width">
    <Link className="tour-arrow" to="/destinations">← Explore destinations</Link>
    <h1>Photo credits</h1>
    {destinations.map((item) => <section key={item.id} id={item.id} className="tour-section">
      <h2>{item.title}</h2><ul>
        {[...item.photos, ...(item.hotels || []).flatMap((stay) => stay.photo ? [stay.photo] : [])].map((photo, i) => <li key={`${photo.src}-${i}`}>
          <strong>{photo.caption}</strong> · {photo.author} · <a href={photo.licenseUrl}>{photo.license}</a> · <a href={photo.source}>Original photograph</a>
          {photo.src.startsWith('/assets/tourism/') && <small> Display copies may be resized and cropped to fit.</small>}
        </li>)}
      </ul>
    </section>)}
  </div></main>
}
