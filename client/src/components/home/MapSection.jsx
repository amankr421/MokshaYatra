import React from 'react'
import SectionReveal from '../common/SectionReveal'
import '../../styles/map-section.css'

export default function MapSection() {
  return (
    <section className="map-section" id="location">
      <SectionReveal className="map-heading">
        <h2>📍 Location — Sita Kund, Gaya (Bihar)</h2>
        <p>Find us easily on Google Maps below</p>
      </SectionReveal>
      <SectionReveal className="map-embed" motion="focus" delay={85}>
        <iframe
          title="MokshaYatra location on Google Maps"
          src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3644.479122338517!2d85.0070666!3d24.7774081!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x39f32c642a6b2c8d%3A0x947e3948a0a1ac0f!2sSita%20Kund%2C%20Gaya%2C%20Bihar%20823003!5e0!3m2!1sen!2sin!4v1730809000000!5m2!1sen!2sin"
          allowFullScreen
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </SectionReveal>
    </section>
  )
}
