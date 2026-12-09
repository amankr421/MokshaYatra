import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { submitEnquiry } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import SectionReveal from '../common/SectionReveal'
import SiteImage from '../common/SiteImage'
import { GlareHover } from '../react-bits/Effects'

export default function Contact() {
  const { currentUser, getToken, loading } = useAuth()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const phone = import.meta.env.VITE_SUPPORT_PHONE?.trim()
  const email = import.meta.env.VITE_SUPPORT_EMAIL?.trim()
  const address = import.meta.env.VITE_SUPPORT_ADDRESS?.trim()
  const whatsapp = import.meta.env.VITE_SUPPORT_WHATSAPP?.replace(/\D/g, '')

  async function handleSubmit(e) {
    e.preventDefault()
    if (busy || !currentUser) return
    setBusy(true)
    setStatus('')
    setError('')
    try {
      await submitEnquiry(message, getToken())
      setStatus('Your enquiry was received.')
      setMessage('')
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send your enquiry. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="contact pilgrim-section" id="contact" aria-labelledby="contact-title">
      <div className="container">
        <SectionReveal className="pilgrim-head">
          <h2 id="contact-title">Connect With Us</h2>
          <p>Ask about your family’s rituals, travel dates or stay in Gaya Ji.</p>
        </SectionReveal>
        <div className="pilgrim-split contact-content">
          <SectionReveal className="contact-info">
            <GlareHover as="figure" className="pilgrim-photo contact-photo">
              <SiteImage src="/assets/images/gaya-falgu-river.jpg" imageKey="contact-cover.jpg" alt="Falgu River in Gaya Ji" loading="lazy" />
              <figcaption><strong>Gaya Ji, Bihar</strong><span>Falgu River</span></figcaption>
            </GlareHover>
            <ul className="contact-channels">
              <li><i className="fas fa-map-marker-alt" aria-hidden="true" />
                <div><strong>Location</strong><p>{address || 'Gaya, Bihar'}</p><a href="#location">See location on map</a></div>
              </li>
              {phone && <li><i className="fas fa-phone" aria-hidden="true" /><div><strong>Phone</strong><a href={`tel:${phone}`}>{phone}</a></div></li>}
              {email && <li><i className="fas fa-envelope" aria-hidden="true" /><div><strong>Email</strong><a href={`mailto:${email}`}>{email}</a></div></li>}
              {whatsapp && <li><i className="fab fa-whatsapp" aria-hidden="true" /><div><strong>WhatsApp</strong>
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">Chat with MokshaYatra</a></div></li>}
            </ul>
          </SectionReveal>
          <SectionReveal className="contact-form" delay={90}>
            <h3>Send an enquiry</h3>
            {loading ? <p role="status">Checking your account…</p> : !currentUser ? (
              <p><Link to="/login" state={{ returnTo: '/#contact' }}>Sign in</Link> to send an enquiry and view replies in your dashboard.</p>
            ) : (
            <form id="contact-form" onSubmit={handleSubmit}>
              <p>Sending as <strong>{currentUser.firstName} {currentUser.lastName}</strong></p>
              <div className="form-group">
                <label htmlFor="contact-message">Your message</label>
                <textarea id="contact-message" rows="5" maxLength={2000} required value={message}
                  onChange={(e) => setMessage(e.target.value)}></textarea>
              </div>
              <button type="submit" className="submit-btn" disabled={busy}>{busy ? 'Sending…' : 'Send message'} <span aria-hidden="true">→</span></button>
              {status && <p className="contact-feedback" role="status">{status}</p>}
              {error && <p className="contact-feedback contact-feedback-error" role="alert">{error}</p>}
              <Link className="contact-enquiries-link" to="/dashboard#my-enquiries">View My Enquiries</Link>
            </form>
            )}
          </SectionReveal>
        </div>
      </div>
    </section>
  )
}
