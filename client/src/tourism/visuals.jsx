import React, { useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { inlineAttribution, modificationNotice } from '../../../shared/tourism/attribution.mjs'
import GalleryCarousel from '../components/common/GalleryCarousel'
import { destinationPath, findDestinations, mapLabel, mapsDirections, packagePath } from './catalog'
import '../styles/tourism.css'

export function PhotoAttribution({ photo }) {
  if (!photo || !inlineAttribution(photo)) return null
  return <small className="tour-inline-credit">
    {photo.author && <span>{photo.author}</span>}
    {photo.licenseUrl ? <a href={photo.licenseUrl}>{photo.license || 'License'}</a> : photo.license && <span>{photo.license}</span>}
    {photo.source && <a href={photo.source}>Original source</a>}
    {modificationNotice(photo) && <span>{modificationNotice(photo)}</span>}
  </small>
}

export function TourPhoto({ photo, priority = false, sizes = '(max-width: 680px) 96vw, 40vw', ...props }) {
  if (!photo) return null
  const responsive = photo.srcSmall && photo.smallWidth && photo.width > photo.smallWidth
  return <img src={photo.src} srcSet={responsive ? `${photo.srcSmall} ${photo.smallWidth}w, ${photo.src} ${photo.width}w` : undefined}
    width={photo.width || undefined} height={photo.height || undefined}
    sizes={sizes} alt={photo.caption} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined}
    decoding="async" {...props} />
}

export function DestinationSearch({ items, compact = false, value, onChange, onNavigate }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(-1)
  const [open, setOpen] = useState(false)
  const id = useId()
  const navigate = useNavigate()
  const input = value ?? query
  const results = input.trim() ? findDestinations(items, input).slice(0, 5) : []
  const expanded = open && results.length > 0

  function select(item) {
    setOpen(false)
    onNavigate?.()
    navigate(item ? destinationPath(item.id) : '/destinations' + (input.trim() ? '?q=' + encodeURIComponent(input.trim()) : ''))
  }

  function keys(event) {
    if (event.key === 'Escape') {
      if (expanded) event.preventDefault()
      setOpen(false)
    }
    if (event.key === 'Enter' && expanded && results[active]) {
      event.preventDefault()
      select(results[active])
      return
    }
    if (!results.length || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    setOpen(true)
    setActive((index) => event.key === 'ArrowDown' ? (index + 1) % results.length
      : (index < 1 ? results.length : index) - 1)
  }

  return <form className={`tour-search${compact ? ' tour-search-compact' : ''}`} role="search"
    onSubmit={(e) => { e.preventDefault(); select(expanded ? results[active] : undefined) }}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
    <label htmlFor={id + '-query'} className="tour-sr-only">Search destinations</label>
    <i className="fas fa-search" aria-hidden="true" />
    <input id={id + '-query'} type="text" role="combobox" aria-autocomplete="list" aria-expanded={expanded}
      aria-controls={expanded ? id + '-results' : undefined}
      aria-activedescendant={expanded && active >= 0 ? id + '-option-' + active : undefined}
      placeholder="Search Gaya Ji or Bodh Gaya" value={input} onFocus={() => setOpen(true)} onKeyDown={keys}
      autoComplete="off" maxLength={100} onChange={(event) => {
        setActive(-1); setOpen(true); (onChange || setQuery)(event.target.value)
      }} />
    <button type="submit" aria-label="Search all destinations">Search</button>
    {expanded && <ul id={id + '-results'} role="listbox">
      {results.map((item, i) => <li key={item.id} id={id + '-option-' + i} role="option" aria-selected={active === i}
        onMouseDown={(event) => event.preventDefault()} onClick={() => select(item)}>
        <TourPhoto photo={item.photos[0]} sizes="56px" alt="" />
        <span><strong>{item.title}</strong><small>{item.area} · {item.category}</small></span>
      </li>)}
    </ul>}
  </form>
}

export function DestinationCard({ item }) {
  return <Link to={destinationPath(item.id)} className="tour-card">
    <div className={`tour-card-photo${item.id === 'great-buddha-statue' ? ' tour-photo-statue' : ''}`}><TourPhoto photo={item.photos[0]} /></div>
    <div className="tour-card-content">
      <p className="tour-kicker">{item.area} · {item.category}</p>
      <h3>{item.title}</h3>
      <p>{item.summary}</p>
      <span className="tour-arrow">View details <span aria-hidden="true">↗</span></span>
    </div>
  </Link>
}

export function PackageCard({ item, photo }) {
  return <Link to={packagePath(item.id)} className="tour-card tour-package-card">
    <div className={`tour-card-photo${item.image === 'great-buddha-statue' ? ' tour-photo-statue' : ''}`}><TourPhoto photo={photo} /><span className="tour-duration">{item.duration}</span></div>
    <div className="tour-card-content">
      <h3>{item.title}</h3><p>{item.summary}</p>
      {item.pricePaise && <p className="tour-price">From {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(item.pricePaise / 100)} <small>per group of 1–4</small></p>}
      <span className="tour-arrow">Explore itinerary <span aria-hidden="true">↗</span></span>
    </div>
  </Link>
}

export function TourHero({ title, kicker, description, photo, trail, children, split = false, portrait = false, className = '' }) {
  const classes = ['tourism-hero', split && 'tourism-hero-split', portrait && 'tourism-hero-portrait', className]
  return <header className={classes.filter(Boolean).join(' ')}>
    <TourPhoto photo={photo} priority sizes={split ? '(max-width: 680px) 100vw, 56vw' : '100vw'} className="tour-hero-photo" />
    <div className="tour-hero-inner">
      <nav className="tour-trail" aria-label="Breadcrumb">
        <Link to="/">Home</Link>{trail && <><span aria-hidden="true">/</span><Link to={trail.to}>{trail.label}</Link></>}
        <span aria-hidden="true">/</span><span aria-current="page">{title}</span>
      </nav>
      <div className="tour-hero-title">
        <p className="tour-kicker">{kicker}</p><h1>{title}</h1><p>{description}</p>{children}
      </div>
    </div>
  </header>
}

export function TourGallery({ photos, title }) {
  const dialog = useRef(null)
  const start = useRef(0)
  const [index, setIndex] = useState(0)
  const move = (delta) => setIndex((current) => (current + delta + photos.length) % photos.length)
  if (!photos.length) return null
  const current = photos[index] || photos[0]
  return <div className="tour-destination-gallery">
    <GalleryCarousel id="photos" title="Photo gallery" label={`${title} photos`}
      key={photos.map((photo) => photo.src).join('|')}
      photos={photos.map((photo) => ({ ...photo, id: photo.src, title: photo.caption }))}
      renderPhoto={(photo, active) => <TourPhoto photo={photo} sizes={active ? '(max-width: 680px) 76vw, 52vw' : '280px'} alt={active ? photo.caption : ''} draggable="false" />}
      renderCredit={(photo) => <PhotoAttribution photo={photo} />}
      onOpen={(i) => { setIndex(i); dialog.current.showModal() }} />
    <dialog className="tour-lightbox" ref={dialog} aria-label={`${title} photo gallery`} onKeyDown={(event) => {
      if (event.key === 'ArrowLeft') move(-1)
      if (event.key === 'ArrowRight') move(1)
    }}>
      <div className="tour-lightbox-controls">
        <span aria-live="polite">{index + 1} / {photos.length}</span>
        <button type="button" onClick={() => dialog.current.close()} aria-label="Close photo viewer">×</button>
      </div>
      <figure onTouchStart={(event) => { start.current = event.changedTouches[0].screenX }} onTouchEnd={(event) => {
        const offset = event.changedTouches[0].screenX - start.current
        if (Math.abs(offset) > 45) move(offset < 0 ? 1 : -1)
      }}>
        <TourPhoto photo={current} sizes="90vw" />
        <figcaption>{current.caption}<PhotoAttribution photo={current} /></figcaption>
      </figure>
      {photos.length > 1 && <div className="tour-lightbox-controls">
        <button type="button" onClick={() => move(-1)} aria-label="Previous photo">←</button>
        <button type="button" onClick={() => move(1)} aria-label="Next photo">→</button>
      </div>}
    </dialog>
  </div>
}

export function DestinationMap({ item, items = [] }) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState('')
  const place = item || items.find((entry) => entry.id === selected) || items[0]
  if (!place) return null
  const target = mapLabel(place)
  return <div className="tour-map">
    <div className="tour-map-controls">
      {item ? <p><strong>{item.title}</strong><br />{item.address}</p> : <label>Show a destination
        <select value={place.id} onChange={(event) => setSelected(event.target.value)}>{items.map((entry) =>
          <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select>
      </label>}
      <a href={mapsDirections(target)} target="_blank" rel="noreferrer">Get directions ↗</a>
    </div>
    {open ? <iframe title={place.title + ' map'} src={`https://maps.google.com/maps?q=${encodeURIComponent(target)}&output=embed`}
      loading="lazy" referrerPolicy="no-referrer" /> : <button type="button" className="tour-map-load" onClick={() => setOpen(true)}>
      <i className="fas fa-map-marked-alt" aria-hidden="true" /> Load interactive map
    </button>}
  </div>
}

export function ShareDestination({ title }) {
  const [status, setStatus] = useState('')
  return <div className="tour-share">
    <button className="tour-button tour-button-outline" type="button" onClick={async () => {
      try {
        if (navigator.share) await navigator.share({ title, url: window.location.href })
        else { await navigator.clipboard.writeText(window.location.href); setStatus('Link copied.') }
      } catch (error) {
        if (error.name !== 'AbortError') setStatus('Copy the address from your browser to share this page.')
      }
    }}>Share destination</button>
    {status && <small role="status">{status}</small>}
  </div>
}
