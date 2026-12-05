import React from 'react'
import { useBooking } from '../../context/BookingContext'
import { displayPrices } from '../../utils/packagePrices'
import { PACKAGE_DETAILS } from '../../utils/travelGuide'
import { formatINR } from '../../utils/adminHelpers'
import SectionReveal from '../common/SectionReveal'
import SiteImage from '../common/SiteImage'
import { assetImage } from '../../utils/siteContentDefaults'

const PACKAGE_IMAGES = { Silver: 'gaya-falgu-river.jpg', Gold: 'temple 3.webp', Platinum: 'mahabodhi.png' }

export default function Packages() {
  const { startBooking, config } = useBooking()
  const prices = config?.packages ?? displayPrices
  return (
    <section className="packages pilgrim-section" id="packages" aria-labelledby="package-title">
      <div className="container">
        <SectionReveal className="pilgrim-head">
          <h2 id="package-title">Sacred Journey Packages</h2>
          <p>Compare ritual guidance, accommodation and local transport for your Gaya Ji visit.</p>
        </SectionReveal>
        <div className="packages-grid">
          {PACKAGE_DETAILS.map((pkg, index) => (
            <SectionReveal as="article" key={pkg.key} className={`package-card ${pkg.featured ? 'featured' : ''}`} delay={90 * index}>
              <div className="package-header">
                <SiteImage src={assetImage(PACKAGE_IMAGES[pkg.key])} imageKey={`package-${pkg.key.toLowerCase()}.jpg`} alt="" loading="lazy" />
                <h3>{pkg.key}</h3>
              </div>
              <div className="package-card-details">
                <p className="package-price"><strong>{formatINR(prices[pkg.key] ?? displayPrices[pkg.key])}</strong> / person</p>
                <ul className="package-features">
                  {pkg.features.map(({ label, icon }) => <li className="feature" key={label}>
                    <i className={`fas ${icon}`} aria-hidden="true" /><span>{label}</span>
                  </li>)}
                </ul>
                <button type="button" className="select-plan" data-plan={pkg.key} onClick={() => startBooking(pkg.key)}>
                  Select Plan<span aria-hidden="true"> →</span>
                </button>
              </div>
            </SectionReveal>
          ))}
        </div>
        <p className="package-help">Questions about dates, pickup or ritual arrangements? <a className="pilgrim-link" href="#contact">Ask us before booking</a></p>
      </div>
    </section>
  )
}
