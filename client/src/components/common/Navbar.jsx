import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import SiteImage from './SiteImage'
import { useTourismCatalog } from '../../tourism/catalog'
import { DestinationSearch } from '../../tourism/visuals'
import { NotificationBell } from '../../notifications/CustomerNotifications'

const NAV_LINKS = [
  ['/#home', 'Home', 'fa-home'], ['/#ritual', 'Pind Daan & Rituals', 'fa-fire'],
  ['/destinations', 'Explore Destinations', 'fa-map-marker-alt'], ['/travel-packages', 'Travel Packages', 'fa-briefcase'],
  ['/#about', 'About Us', 'fa-info-circle'], ['/#contact', 'Contact Us', 'fa-phone'],
]
const MORE_LINKS = [
  ['/#packages', 'Pind Daan packages', 'fa-suitcase'], ['/#history', 'History', 'fa-landmark'],
  ['/#celebrity', 'Notable visitors', 'fa-users'], ['/#gallery', 'Gallery', 'fa-images'],
  ['/#testimonials', 'Testimonials', 'fa-comment-dots'], ['/#faq', 'Frequently Asked Questions', 'fa-question-circle'],
  ['/#location', 'Location & directions', 'fa-map'], ['/privacy', 'Privacy Policy', 'fa-shield-alt'],
  ['/terms', 'Terms & Conditions', 'fa-file-alt'], ['/booking-policy', 'Cancellation & Refund Policy', 'fa-undo'],
  ['/licenses', 'Photo Licenses', 'fa-camera'],
]
const ACCOUNT_LINKS = [
  ['/dashboard?view=trips', 'My Trips', 'fa-suitcase'], ['/dashboard?view=payments', 'Payments & Receipts', 'fa-wallet'],
  ['/dashboard?view=requests', 'Requests & Quotations', 'fa-file-alt'], ['/dashboard/notifications', 'Notifications', 'fa-bell'],
  ['/dashboard?view=support', 'Help & Support', 'fa-headset'], ['/dashboard?view=profile', 'My Profile', 'fa-user'],
]

function NavIcon({ name }) {
  return <i className={'fas ' + name} aria-hidden="true" />
}

function MenuSearch({ onNavigate }) {
  const { destinations } = useTourismCatalog()
  return <DestinationSearch items={destinations} compact onNavigate={onNavigate} />
}

export default function Navbar() {
  const dialogRef = useRef(null)
  const triggerRef = useRef(null)
  const closeRef = useRef(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [active, setActive] = useState('home')
  const { currentUser, logout } = useAuth()
  const { pathname, key, search } = useLocation()
  const navigate = useNavigate()
  const onHome = pathname === '/'

  useLayoutEffect(() => {
    if (dialogRef.current?.open) dialogRef.current.close()
  }, [key])

  useEffect(() => {
    if (!onHome) return
    const sectionIds = new Set([...NAV_LINKS, ...MORE_LINKS].filter(([href]) => href.startsWith('/#')).map(([href]) => href.slice(2)))
    const sections = [...document.querySelectorAll('[id]')].filter(({ id }) => sectionIds.has(id))
    let frame
    function sync() {
      const current = window.scrollY > 0 ? sections.findLast((section) => section.getBoundingClientRect().top <= 180) : null
      setActive(current?.id ?? 'home')
    }
    function onScroll() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(sync)
    }
    sync()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [onHome])

  function openMenu() {
    dialogRef.current.showModal()
    closeRef.current?.focus({ preventScroll: true })
    setMenuOpen(true)
  }

  function closeMenu() {
    dialogRef.current.close()
  }

  function closeOnNavigate(event) {
    if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) closeMenu()
  }

  function menuLink([href, label, icon]) {
    const current = href.startsWith('/#') ? (onHome && active === href.slice(2) ? 'location' : undefined)
      : pathname + search === href || pathname.startsWith(href + '/') ? 'page' : undefined
    return <Link key={href} className="site-menu-row" to={href} aria-current={current} onClick={closeOnNavigate}>
      <NavIcon name={icon} /><span>{label}</span><NavIcon name="fa-chevron-right" />
    </Link>
  }

  return (
    <>
      <header className="site-nav" id="navbar">
        <Link to="/#home" className="site-nav-brand">
          <SiteImage src="/assets/images/navbarlogo.png" alt="" width={32} height={32} />
          <span>MokshaYatra</span>
        </Link>
        <div className="site-nav-actions">
          {currentUser ? <>
            <Link className="site-nav-control" to="/dashboard" aria-label="My Dashboard">
              <NavIcon name="fa-th-large" /><span className="site-nav-dashboard">Dashboard</span><span className="site-nav-trips">Trips</span>
            </Link>
            <NotificationBell dismiss={menuOpen} />
          </> : <Link className="site-nav-control" to="/login"><NavIcon name="fa-user" /><span>Sign In</span></Link>}
          <button ref={triggerRef} type="button" className="site-nav-control" aria-label="Open navigation"
            aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls="site-menu" onClick={openMenu}>
            <NavIcon name="fa-bars" /><span>Menu</span>
          </button>
        </div>
      </header>
      <dialog ref={dialogRef} className="site-menu-drawer" id="site-menu" aria-labelledby="site-menu-heading"
        onClose={() => {
          if (dialogRef.current?.open) return
          setMenuOpen(false)
          triggerRef.current?.focus({ preventScroll: true })
        }}
        onClick={(event) => { if (event.target === event.currentTarget) closeMenu() }}>
        <div className="site-menu-surface">
          <div className="site-menu-top">
            <h2 id="site-menu-heading">Menu</h2>
            <button ref={closeRef} type="button" className="site-menu-close" aria-label="Close navigation" onClick={closeMenu}>×</button>
          </div>
          {currentUser && <div className="site-menu-customer">
            <div className="site-menu-profile">
              <span className="site-menu-profile-icon"><NavIcon name="fa-user" /></span>
              <div><p>Namaste</p><strong>{[currentUser.firstName, currentUser.lastName].filter(Boolean).join(' ')}</strong><small>MokshaYatra customer</small></div>
            </div>
            <Link className="site-menu-primary" to="/dashboard" onClick={closeOnNavigate}><NavIcon name="fa-th-large" />My Dashboard<NavIcon name="fa-arrow-right" /></Link>
          </div>}
          <section aria-labelledby="site-menu-search">
            <h3 id="site-menu-search" className="site-menu-label">Search</h3>
            {menuOpen && <MenuSearch onNavigate={closeMenu} />}
          </section>
          <nav className="site-menu-links" aria-labelledby="site-menu-explore">
            <h3 id="site-menu-explore" className="site-menu-label">Explore MokshaYatra</h3>
            {NAV_LINKS.map(menuLink)}
            <details className="site-menu-more">
              <summary><NavIcon name="fa-chevron-right" />More from MokshaYatra</summary>
              {MORE_LINKS.map(menuLink)}
            </details>
          </nav>
          <nav className="site-menu-account" aria-labelledby="site-menu-account">
            <h3 id="site-menu-account" className="site-menu-label">{currentUser ? 'My Account' : 'Account'}</h3>
            {currentUser ? ACCOUNT_LINKS.map(menuLink) : <>
              <Link className="site-menu-primary" to="/login" onClick={closeOnNavigate}><NavIcon name="fa-sign-in-alt" />Sign In</Link>
              {menuLink(['/register', 'Create an Account', 'fa-user-plus'])}
            </>}
          </nav>
          {currentUser && <button type="button" className="site-menu-sign-out" onClick={() => { closeMenu(); logout(); navigate('/', { replace: true }) }}>
            <NavIcon name="fa-sign-out-alt" />Sign Out
          </button>}
        </div>
      </dialog>
    </>
  )
}
