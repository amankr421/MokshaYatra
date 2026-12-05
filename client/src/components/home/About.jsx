import React from 'react'
import SectionReveal from '../common/SectionReveal'
import SiteImage from '../common/SiteImage'
import { GlareHover, SpotlightCard } from '../react-bits/Effects'

export default function About() {
  return (
    <section className="about pilgrim-section" id="about" aria-labelledby="about-title">
      <div className="container pilgrim-split about-content">
        <SectionReveal motion="from-left">
          <GlareHover as="figure" className="pilgrim-photo about-image">
            <SiteImage src="/assets/images/temple%203.webp" imageKey="about-cover.jpg" alt="Vishnupad Temple in Gaya Ji" loading="lazy" />
            <figcaption><strong>Vishnupad Temple</strong><span>Gaya Ji, Bihar</span></figcaption>
          </GlareHover>
        </SectionReveal>
        <div className="about-text">
          <SectionReveal className="pilgrim-head" motion="from-right">
            <h2 id="about-title">About Gaya Ji</h2>
            <p>On the banks of the Falgu, families gather to honour the people who came before them.</p>
          </SectionReveal>
          <SectionReveal className="about-story" delay={70}>
            <p>In Hindu tradition, Lord Rama came to Gaya to perform Pind Daan for his father, King Dasharatha. Today, families still visit the Falgu ghats and Vishnupad Temple to offer ancestral prayers.</p>
            <p>During the sixteen days of Pitru Paksha, pilgrims come to Gaya Ji for Shraddha, Tarpan and Pind Daan.</p>
          </SectionReveal>
          <SectionReveal delay={120}>
            <SpotlightCard className="about-purpose">
              <i className="fas fa-om" aria-hidden="true" />
              <div><h3>How MokshaYatra can help</h3><p>Plan your ritual with a Panda Ji, arrange a place to stay and coordinate local pickup for your family.</p></div>
            </SpotlightCard>
          </SectionReveal>
          <a className="pilgrim-link" href="#ritual">Learn about Pind Daan <span aria-hidden="true">→</span></a>
        </div>
      </div>
    </section>
  )
}
