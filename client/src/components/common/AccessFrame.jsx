import React from 'react'
import { Link } from 'react-router-dom'
import { cssImage, useSiteContent } from '../../context/SiteContentContext'
import SiteImage from './SiteImage'
import '../../styles/access-frame.css'

export default function AccessFrame({ title, description, admin = false, children }) {
  const { imageFor } = useSiteContent()
  const cover = admin ? imageFor('/assets/images/temple.jpeg', 'admin-access.jpg')
    : imageFor('/assets/images/gaya-falgu-river.jpg', 'customer-access.jpg')
  return (
    <div className={`access-page${admin ? ' access-page-admin' : ''}`}>
      <header className="access-top">
        <Link to="/" className="access-brand"><span aria-hidden="true">ॐ</span> MokshaYatra</Link>
        <Link to="/" className="access-back"><i className="fas fa-arrow-left" aria-hidden="true"></i> Back to Home</Link>
      </header>
      <main className="access-layout">
        <div className="access-photo" aria-hidden="true" style={{ '--site-cover': cssImage(cover) }}>
          <span className="access-photo-symbol">ॐ</span>
          <div><span>BIHAR, INDIA</span><p>Gaya Ji</p></div>
        </div>
        <section className="access-card" aria-labelledby="access-heading">
          <div className="access-heading">
            <SiteImage src="/assets/images/navbarlogo.png" alt="" width={64} height={64} />
            <h1 id="access-heading">{title}</h1>
            <p>{description}</p>
          </div>
          {children}
        </section>
      </main>
    </div>
  )
}
