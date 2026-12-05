import React from 'react'
import SectionReveal from '../common/SectionReveal'
import SiteImage from '../common/SiteImage'
import { SpotlightCard } from '../react-bits/Effects'

const CARDS = [
  { icon: 'fa-hands', title: 'Remember your ancestors', desc: 'Families gather with reverence to honour loved ones and offer prayers for their peace.' },
  { icon: 'fa-hand-holding-water', title: 'Tarpan and pind offerings', desc: 'Panda Ji guides your family through the water offerings and pind samagri according to your tradition.' },
  { icon: 'fa-om', title: 'Prayers for moksha', desc: 'In Hindu tradition, these rites express the family’s hope for the departed souls to find peace and liberation.' },
]

export default function RitualImportance() {
  return (
    <section className="ritual-importance pilgrim-section" id="ritual" aria-labelledby="ritual-title">
      <div className="container">
        <SectionReveal className="pilgrim-head">
          <h2 id="ritual-title">The Sacred Significance of Pind Daan</h2>
          <p>A rite of remembrance for the generations who came before us.</p>
        </SectionReveal>
        <div className="pilgrim-split ritual-layout">
          <SectionReveal as="figure" className="pilgrim-photo ritual-photo" motion="from-left">
            <SiteImage src="/assets/images/aarti.jpg" imageKey="ritual-cover.jpg" alt="Devotional lamps during aarti" loading="lazy" />
            <figcaption>Evening aarti</figcaption>
          </SectionReveal>
          <div className="ritual-cards">
            {CARDS.map((card, index) => (
              <SectionReveal key={card.title} motion="from-right" delay={index * 90}>
                <SpotlightCard as="article" className="ritual-card">
                  <span className="ritual-icon"><i className={`fas ${card.icon}`} aria-hidden="true" /></span>
                  <div><h3>{card.title}</h3><p>{card.desc}</p></div>
                </SpotlightCard>
              </SectionReveal>
            ))}
            <a className="pilgrim-link" href="#contact">Ask about Pind Daan <span aria-hidden="true">→</span></a>
          </div>
        </div>
      </div>
    </section>
  )
}
