import React from 'react'
import SectionReveal from '../common/SectionReveal'
import SiteImage from '../common/SiteImage'
import { GlareHover } from '../react-bits/Effects'

const STORIES = [
  ['Vishnupad Temple', 'The shrine on the banks of the Falgu River is known for the sacred footprint of Lord Vishnu. Bihar Tourism records that Queen Ahilyabai built the temple in 1787.'],
  ['Falgu River', 'The ghats are an important place for tarpan and ancestral offerings. Families often combine rituals by the river with prayers at Vishnupad.'],
  ['Pitru Paksha', 'This sixteen-day observance is dedicated to honouring ancestors. Many families travel to Gaya Ji to perform Shraddh, Tarpan and Pind Daan during this period.'],
]

export default function History() {
  return (
    <section className="history pilgrim-section" id="history" aria-labelledby="history-title">
      <div className="container pilgrim-split history-layout">
        <div>
          <SectionReveal className="pilgrim-head">
            <h2 id="history-title">History &amp; Beliefs of Pind Daan</h2>
            <p>Gaya Ji’s temple, river and rituals have drawn generations of pilgrims to honour their ancestors.</p>
          </SectionReveal>
          <ol className="history-stories">
            {STORIES.map(([title, story], index) => <SectionReveal as="li" key={title} delay={index * 80}>
              <h3>{title}</h3><p>{story}</p>
            </SectionReveal>)}
          </ol>
          <a className="pilgrim-link" href="https://tourism.bihar.gov.in/en/destinations/gaya/vishnupad-temple" target="_blank" rel="noreferrer">
            Explore Vishnupad Temple <span aria-hidden="true">↗</span>
          </a>
        </div>
        <SectionReveal>
          <GlareHover as="figure" className="pilgrim-photo history-photo">
            <SiteImage src="/assets/images/temple.jpeg" imageKey="history-cover.jpg" alt="Vishnupad Temple in Gaya Ji" loading="lazy" />
            <figcaption>Vishnupad Temple · Gaya Ji, Bihar</figcaption>
          </GlareHover>
        </SectionReveal>
      </div>
    </section>
  )
}
