import React from 'react'
import { Link } from 'react-router-dom'
import { DestinationCard, DestinationSearch } from './visuals'
import { packagePath, useTourismCatalog } from './catalog'

export default function HomeTourism() {
  const { destinations, packages } = useTourismCatalog()
  const featured = destinations.filter((place) => place.featured).slice(0, 3)
  return <section className="tour-home" aria-labelledby="tour-home-heading">
    <div className="tour-width">
      <div className="tour-home-head">
        <div><h2 id="tour-home-heading">Discover Gaya Ji & Bodh Gaya</h2>
          <p>Plan a pilgrimage or make time for the temples, riverfront and monasteries.</p></div>
        <DestinationSearch items={destinations} />
      </div>
      <div className="tour-service-grid">
        <Link className="tour-service" to="/#packages">
          <i className="fas fa-om" aria-hidden="true" /><span><strong>Spiritual Pilgrimage & Pind Daan</strong><small>Rituals and dedicated pilgrimage packages ↗</small></span>
        </Link>
        <Link className="tour-service" to="/travel-packages">
          <i className="fas fa-compass" aria-hidden="true" /><span><strong>Gaya & Bodh Gaya Tours</strong><small>Sightseeing itineraries and private quotes ↗</small></span>
        </Link>
      </div>
      <div className="tour-grid">
        {featured.map((item) => <DestinationCard key={item.id} item={item} />)}
      </div>
      <div className="tour-actions">
        <Link className="tour-button" to="/destinations">Explore all destinations</Link>
        {packages.slice(0, 2).map((item) => <Link key={item.id} className="tour-arrow" to={packagePath(item.id)}>{item.title} ↗</Link>)}
      </div>
    </div>
  </section>
}
