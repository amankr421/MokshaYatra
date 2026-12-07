import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import SiteImage from './SiteImage'
import { useTourismCatalog } from '../../tourism/catalog'
import { DestinationSearch } from '../../tourism/visuals'
import { NotificationBell } from '../../notifications/CustomerNotifications'

const NAV_LINKS = [
  ['home', 'Home'], ['ritual', 'Pind Daan & Rituals'], ['/destinations', 'Explore Destinations'],
  ['/travel-packages', 'Travel Packages'], ['about', 'About Us'], ['contact', 'Contact Us'],
]
const MORE_LINKS = [
  ['packages', 'Pind Daan packages'], ['history', 'History'], ['celebrity', 'Notable visitors'],
  ['gallery', 'Gallery'], ['testimonials', 'Testimonials'], ['faq', 'FAQs'],
]

function MenuSearch({ onNavigate }) {
  const { destinations } = useTourismCatalog()
  return <DestinationSearch items={destinations} compact onNavigate={onNavigate} />
}

export default function Navbar() {
  const dialogRef = useRef(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [active, setActive] = useState('home')
  const { currentUser, logout } = useAuth()
  const initial = Array.from(currentUser?.firstName?.trim() || currentUser?.lastName?.trim() || '')[0]?.toLocaleUpperCase()
  const { pathname, hash } = useLocation()
  const onHome = pathname === '/'
  const onDashboard = pathname === '/dashboard' || pathname.startsWith('/dashboard/')

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog.open) dialog.close()
  }, [pathname, hash])

  useEffect(() => {
    if (!onHome) return
    const sections = [...NAV_LINKS, ...MORE_LINKS].map(([id]) => document.getElementById(id)).filter(Boolean)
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
    setMenuOpen(true)
  }

  function closeMenu() {
    dialogRef.current.close()
    setMenuOpen(false)
  }

  function closeOnNavigate(event) {
    if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) closeMenu()
  }

  function handleLogout() {
    closeMenu()
    logout()
    window.location.replace('/')
  }

  return (
    <>
      <header className="site-nav" id="navbar">
        <Link to="/#home" className="site-nav-brand">
          <SiteImage src="/assets/images/navbarlogo.png" alt="" width={32} height={32} />
          <span>MokshaYatra</span>
        </Link>
        <div className="site-nav-actions">
        {currentUser && <NotificationBell />}
        <button type="button" className={`site-menu-trigger${initial ? ' site-menu-trigger-account' : ''}`}
          aria-label="Open navigation" aria-haspopup="dialog"
          aria-expanded={menuOpen} aria-controls="site-menu" onClick={openMenu}>
          {initial ? <b aria-hidden="true">{initial}</b> : <><span aria-hidden="true" /><span aria-hidden="true" /></>}
        </button>
        </div>
      </header>
      <dialog ref={dialogRef} className="site-menu-drawer" id="site-menu" aria-labelledby="site-menu-heading"
        onClose={() => setMenuOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) closeMenu() }}>
        <div className="site-menu-surface">
          <div className="site-menu-top">
            <h2 id="site-menu-heading">Menu</h2>
            <button type="button" className="site-menu-close" aria-label="Close navigation" autoFocus onClick={closeMenu}>×</button>
          </div>
          {menuOpen && <MenuSearch onNavigate={closeMenu} />}
          <nav className="site-menu-links" aria-label="Main navigation">
            {NAV_LINKS.map(([id, label], index) => <Link key={id} to={id.startsWith('/') ? id : '/#' + id}
              aria-current={onHome && active === id ? 'location' : id.startsWith('/') && pathname.startsWith(id) ? 'page' : undefined}
              style={{ '--menu-index': index }} onClick={closeOnNavigate}>
              {label}<span aria-hidden="true">{onHome && active === id ? '↘' : '↗'}</span>
            </Link>)}
            <details className="site-menu-more">
              <summary>More from MokshaYatra</summary>
              {MORE_LINKS.map(([id, label], index) => <Link key={id} to={'/#' + id}
                style={{ '--menu-index': NAV_LINKS.length + index }} onClick={closeOnNavigate}>{label}</Link>)}
            </details>
          </nav>
          <div className="site-menu-account">
            {currentUser ? <>
              <p className="site-menu-user">{currentUser.firstName} {currentUser.lastName}</p>
              <Link to="/dashboard" aria-current={onDashboard ? 'page' : undefined} onClick={closeOnNavigate}>My Account<span aria-hidden="true">↗</span></Link>
              <Link to="/dashboard/notifications" onClick={closeOnNavigate}>Notifications<span aria-hidden="true">↗</span></Link>
              <button type="button" onClick={handleLogout}>Sign out<span aria-hidden="true">↗</span></button>
            </> : <Link to="/login" onClick={closeOnNavigate}>My Account · Sign In<span aria-hidden="true">↗</span></Link>}
          </div>
        </div>
      </dialog>
    </>
  )
}
