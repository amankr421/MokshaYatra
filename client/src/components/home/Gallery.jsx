import React, { useEffect, useRef, useState } from 'react'
import { useSiteContent } from '../../context/SiteContentContext'
import { BASE_GALLERY, mergeCards } from '../../utils/siteContentDefaults'
import SiteImage from '../common/SiteImage'
import SectionReveal from '../common/SectionReveal'

export default function Gallery() {
  const { records } = useSiteContent()
  const photos = mergeCards(BASE_GALLERY, records, 'gallery').filter((photo) => !photo.hidden)
  return photos.length > 0 && <GalleryCarousel key={photos.map(({ id }) => id).join('|')} photos={photos} />
}

function GalleryCarousel({ photos }) {
  const sectionRef = useRef(null)
  const touchStart = useRef(null)
  const [current, setCurrent] = useState(0)
  const [visible, setVisible] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [playing, setPlaying] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const total = photos.length
  const wrap = (index) => (index + total) % total
  const active = photos[current]
  const radius = Math.min(3, Math.floor((total - 1) / 2))

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.35 })
    observer.observe(sectionRef.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!playing || !visible || hovered || total < 2) return
    const timer = setInterval(() => {
      if (!document.hidden) setCurrent((index) => (index + 1) % total)
    }, 5000)
    return () => clearInterval(timer)
  }, [hovered, playing, visible, total])

  function move(by) {
    setPlaying(false)
    setCurrent((index) => wrap(index + by))
  }

  return (
    <section className="gallery" id="gallery" ref={sectionRef} aria-labelledby="gallery-title">
      <div className="container">
        <SectionReveal as="h2" id="gallery-title" className="section-title" motion="focus">Sacred Moments Gallery</SectionReveal>
        <div className="gallery-container" role="group" aria-roledescription="carousel" aria-label="Sacred moments"
          onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
          onFocus={(event) => {
            if (!event.target.closest('.gallery-play') && !event.currentTarget.contains(event.relatedTarget)) setPlaying(false)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
            event.preventDefault()
            move(event.key === 'ArrowRight' ? 1 : -1)
          }}>
          <div className="gallery-stage"
            onTouchStart={(event) => {
              const { clientX, clientY } = event.touches[0]
              touchStart.current = event.touches.length === 1 ? [clientX, clientY] : null
            }}
            onTouchEnd={(event) => {
              const start = touchStart.current
              touchStart.current = null
              if (!start || event.touches.length) return
              const { clientX, clientY } = event.changedTouches[0]
              const distance = clientX - start[0]
              if (Math.abs(distance) >= 45 && Math.abs(distance) > Math.abs(clientY - start[1])) move(distance < 0 ? 1 : -1)
            }}
            onTouchCancel={() => { touchStart.current = null }}>
            {photos.map((item, index) => {
              const offset = wrap(index - current + Math.floor(total / 2)) - Math.floor(total / 2)
              if (Math.abs(offset) > 3) return null
              return (
                <figure className="gallery-slide" data-offset={offset} key={item.id} aria-hidden={offset !== 0}>
                  <SiteImage src={item.image} alt={offset === 0 ? item.title : ''} loading="lazy" draggable="false" />
                  {offset === 0 && <figcaption><strong>{item.title}</strong><span>{item.description}</span></figcaption>}
                </figure>
              )
            })}
          </div>
          {total > 1 && <button type="button" className="gallery-arrow gallery-prev" aria-label="Previous photo" onClick={() => move(-1)}><span aria-hidden="true">←</span></button>}
          {total > 1 && <button type="button" className="gallery-arrow gallery-next" aria-label="Next photo" onClick={() => move(1)}><span aria-hidden="true">→</span></button>}
          <div className="gallery-controls" aria-label="Photo selection">
            {Array.from({ length: Math.min(total, 7) }, (_, position) => position - radius).map((step) => {
              const index = wrap(current + step)
              return <button type="button" className="gallery-dot" key={step} aria-current={step === 0 ? 'true' : undefined}
                aria-label={`Photo ${index + 1}: ${photos[index].title}`} onClick={() => move(step)} />
            })}
          </div>
          <div className="gallery-meta">
            <span aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
              {current + 1} / {total}<span className="gallery-announcement"> · {active.title}</span>
            </span>
            {total > 1 && <button className="gallery-play" type="button" aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
              onClick={() => setPlaying((value) => !value)}><span aria-hidden="true">{playing ? '❚❚' : '▶'}</span></button>}
          </div>
        </div>
      </div>
    </section>
  )
}
