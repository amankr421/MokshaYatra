import React from 'react'
import { Link } from 'react-router-dom'
import SectionReveal from './SectionReveal'

const PROFILES = [
  { name: 'LinkedIn', icon: 'fa-brands fa-linkedin-in', href: 'https://www.linkedin.com/in/aman-kumar-216bbb255/' },
  { name: 'GitHub', icon: 'fa-brands fa-github', href: 'https://github.com/amankr421' },
  { name: 'Instagram', icon: 'fa-brands fa-instagram', href: 'https://www.instagram.com/mr_aman421/' },
  { name: 'Email', icon: 'fa-solid fa-envelope', href: 'mailto:aman06052004@gmail.com' },
]

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-content">
          <SectionReveal className="footer-brand" motion="from-left">
            <div className="footer-logo">
              <div className="om-symbol-small">ॐ</div>
              <h3>MokshaYatra</h3>
            </div>
            <p className="footer-motto">Om Shanti</p>
            <p>Plan Pind Daan, your stay and local travel in Gaya Ji.</p>
            <Link className="footer-contact" to="/#contact">Contact MokshaYatra <span aria-hidden="true">→</span></Link>
          </SectionReveal>
          <SectionReveal className="footer-links" delay={70}>
            <h4>Quick Links</h4>
            <ul>
              <li><Link to="/#packages">Packages</Link></li>
              <li><Link to="/destinations">Explore destinations</Link></li>
              <li><Link to="/travel-packages">Travel packages</Link></li>
              <li><Link to="/#ritual">Pind Daan</Link></li>
              <li><Link to="/dashboard">My bookings</Link></li>
              <li><Link to="/#faq">FAQs</Link></li>
            </ul>
          </SectionReveal>
          <SectionReveal className="footer-links" delay={140}>
            <h4>Policies</h4>
            <ul>
              <li><Link to="/privacy">Privacy</Link></li>
              <li><Link to="/terms">Terms of use</Link></li>
              <li><Link to="/booking-policy">Booking and cancellation</Link></li>
              <li><Link to="/licenses">Licenses</Link></li>
            </ul>
          </SectionReveal>
        </div>
        <SectionReveal className="footer-creator">
          <p>Designed and built by <strong>Aman Kumar</strong></p>
          <ul className="footer-profile-links" aria-label="Find Aman Kumar online">
            {PROFILES.map(({ name, icon, href }) => (
              <li key={name}>
                <a href={href} {...(href.startsWith('https:') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                  <i className={icon} aria-hidden="true" /> {name}
                </a>
              </li>
            ))}
          </ul>
        </SectionReveal>
        <div className="footer-bottom">
          <p>&copy; {new Date().getFullYear()} MokshaYatra</p>
          <Link className="footer-admin" to="/admin/login">
            <i className="fas fa-user-shield" aria-hidden="true" /> Admin Login
          </Link>
        </div>
      </div>
    </footer>
  )
}
