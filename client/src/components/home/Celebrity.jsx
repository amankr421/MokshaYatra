import React, { useCallback, useEffect, useRef, useState } from 'react'
import SectionReveal from '../common/SectionReveal'
import { GlareHover } from '../react-bits/Effects'
import { useSiteContent } from '../../context/SiteContentContext'
import { BASE_VISITORS, mergeCards } from '../../utils/siteContentDefaults'
import SiteImage from '../common/SiteImage'


export default function Celebrity() {
  const { records } = useSiteContent()
  const visitors = mergeCards(BASE_VISITORS, records, 'visitor').filter((visitor) => !visitor.hidden)
  const trackRef = useRef(null)
  const [edges, setEdges] = useState({ first: true, last: false })
  const syncEdges = useCallback(() => {
    const track = trackRef.current
    if (!track) return
    const first = track.scrollLeft <= 2
    const last = track.scrollWidth - track.clientWidth - track.scrollLeft <= 2
    setEdges((previous) => previous.first === first && previous.last === last ? previous : { first, last })
  }, [])

  useEffect(() => {
    syncEdges()
    if (typeof ResizeObserver === 'undefined' || !trackRef.current) return
    const observer = new ResizeObserver(syncEdges)
    observer.observe(trackRef.current)
    return () => observer.disconnect()
  }, [syncEdges, visitors.length])

  function step(direction) {
    const track = trackRef.current
    const [first, second] = track.children
    if (!second) return
    const distance = second.offsetLeft - first.offsetLeft
    track.scrollBy({ left: direction * distance, behavior: 'auto' })
  }

  function handleKeys(event) {
    if (event.target !== event.currentTarget || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    step(event.key === 'ArrowLeft' ? -1 : 1)
  }

  return visitors.length > 0 && (
    <section className="celebrity pilgrim-section" id="celebrity" aria-labelledby="visitors-title">
      <div className="container">
        <SectionReveal className="pilgrim-head">
          <h2 id="visitors-title">Notable Devotees &amp; Visitors</h2>
          <p>Photographs and accounts of visits to Gaya Ji and Bodh Gaya.</p>
        </SectionReveal>
        <SectionReveal className="celebrity-carousel">
          <div className="carousel-container" id="visitor-cards" ref={trackRef} onScroll={syncEdges}
            role="group" aria-label="Visitor profiles" tabIndex={0} onKeyDown={handleKeys}>
            {visitors.map((visitor) => (
              <GlareHover as="article" className="celebrity-card" key={visitor.id}>
                <SiteImage className="celebrity-image" src={visitor.image} alt={visitor.title} loading="lazy" />
                <div className="celebrity-info">
                  <span className="celebrity-place">{visitor.place}</span>
                  <h3>{visitor.title}</h3>
                  <p>{visitor.description}</p>
                  {visitor.source && <a className="pilgrim-link" href={visitor.source} target="_blank" rel="noreferrer" aria-label={`About the visit by ${visitor.title}`}>
                    About the visit <span aria-hidden="true">↗</span>
                  </a>}
                </div>
              </GlareHover>
            ))}
          </div>
          <div className="carousel-controls" aria-label="Visitor carousel controls">
            <button type="button" aria-label="Previous visitor" aria-controls="visitor-cards" disabled={edges.first} onClick={() => step(-1)}>←</button>
            <button type="button" aria-label="Next visitor" aria-controls="visitor-cards" disabled={edges.last} onClick={() => step(1)}>→</button>
          </div>
        </SectionReveal>
      </div>
    </section>
  )
}
