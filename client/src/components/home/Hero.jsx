import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useBooking } from '../../context/BookingContext'
import { useSiteContent } from '../../context/SiteContentContext'
import { DEFAULT_HERO_VIDEO } from '../../utils/siteContentDefaults'

export default function Hero() {
  const { openPlanSelection } = useBooking()
  const { imageFor, loaded, heroVideo } = useSiteContent()
  const poster = '/assets/images/temple.jpeg'
  const videoRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [failedSource, setFailedSource] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const source = loaded ? (heroVideo && failedSource !== heroVideo ? heroVideo : DEFAULT_HERO_VIDEO) : undefined

  useEffect(() => {
    const video = videoRef.current
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!source) return
    function syncPlayback() {
      if (motion?.matches) video.pause()
      else video.play()?.catch(() => {})
    }
    setPlaying(false)
    setUnavailable(false)
    if (!motion) return
    syncPlayback()
    motion.addEventListener('change', syncPlayback)
    return () => motion.removeEventListener('change', syncPlayback)
  }, [source])

  function toggleVideo() {
    const video = videoRef.current
    if (video.paused) video.play()?.catch(() => {})
    else video.pause()
  }

  return (
    <section className="hero" id="home" aria-labelledby="hero-title">
      <div className="video-background" aria-hidden="true">
        <video ref={videoRef} src={source} muted loop playsInline preload="metadata" poster={imageFor(poster, 'home-poster.jpg')}
          onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => {
            setPlaying(false)
            if (source && source !== DEFAULT_HERO_VIDEO) setFailedSource(source)
            else if (source) setUnavailable(true)
          }} />
      </div>
      <div className="glass-overlay" aria-hidden="true" />
      <div className="hero-content">
        <div className="hero-om" aria-hidden="true">ॐ</div>
        <h1 className="hero-title" id="hero-title">Gaya Ji, the <br />Land of Gyan and Moksha</h1>
        <p className="hero-subtitle">Honour your ancestors with Pind Daan in Gaya Ji. We help your family plan the rituals, stay and local travel.</p>
        <div className="hero-actions">
          <button type="button" className="cta-button" id="book-journey" onClick={openPlanSelection}>
            Book Your Journey <span aria-hidden="true">→</span>
          </button>
          <Link className="hero-secondary" to="/travel-packages">Explore Travel Packages <span aria-hidden="true">→</span></Link>
        </div>
      </div>
      {!unavailable && <button type="button" className="hero-video-toggle" onClick={toggleVideo} disabled={!source}
        aria-label={playing ? 'Pause background video' : 'Play background video'}>
        <i className={playing ? 'fas fa-pause' : 'fas fa-play'} aria-hidden="true" />
      </button>}
    </section>
  )
}
