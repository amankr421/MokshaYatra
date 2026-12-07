import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { listNotifications } from './api'
import { useNotifications } from './NotificationContext'
import './notifications.css'

export const notificationCategories = {
  account: 'Account', booking: 'Bookings', payment: 'Payments & receipts', enquiry: 'Enquiries',
  tourism: 'Tourism', reminder: 'Reminders', security: 'Security', announcement: 'Announcements', festival: 'Festivals', offer: 'Offers',
}
const icons = {
  account: 'fa-user', booking: 'fa-suitcase', payment: 'fa-credit-card', enquiry: 'fa-envelope', tourism: 'fa-compass',
  reminder: 'fa-clock', security: 'fa-shield-alt', announcement: 'fa-bullhorn', festival: 'fa-sun', offer: 'fa-tag',
}
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
export const notificationDate = (value) => dateTime.format(new Date(value))

function NotificationItem({ item, onRead, onRemove, onOpen }) {
  const time = new Date(item.created_at)
  function open() {
    if (!item.read_at) onRead(item.id)
    onOpen?.()
  }
  return <li className="notice-item" data-unread={!item.read_at}>
    <span className="notice-icon"><i className={`fas ${icons[item.category] || 'fa-bell'}`} aria-hidden="true" /></span>
    <div>
      {item.action_url ? <Link className="notice-title" to={item.action_url} onClick={open}>{item.title}</Link>
        : <strong className="notice-title">{item.title}</strong>}
      <p>{item.message}</p>
      <div className="notice-meta">
        {!item.read_at && <strong>Unread</strong>}
        {item.priority === 'high' && <strong className="notice-priority">High priority</strong>}
        <span>{notificationCategories[item.category]}</span><time dateTime={time.toISOString()}>{notificationDate(time)}</time>
      </div>
      {onRemove && <div className="notice-item-actions">
        {!item.read_at && <button type="button" onClick={() => onRead(item.id)}>Mark as read</button>}
        <button type="button" aria-label={`Delete notification: ${item.title}`} onClick={() => onRemove(item.id)}>Delete</button>
      </div>}
      {!onRemove && !item.action_url && !item.read_at && <button type="button" className="notice-inline" onClick={() => onRead(item.id)}>Mark as read</button>}
    </div>
  </li>
}

export function NotificationBell() {
  const notifications = useNotifications()
  const container = useRef(null)
  const trigger = useRef(null)
  const { key } = useLocation()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { setOpen(false); setError('') }, [key])
  useEffect(() => {
    if (!open) return
    function outside(event) { if (!container.current?.contains(event.target)) setOpen(false) }
    function escape(event) {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  if (!notifications?.token) return null
  const { unread, items, ready, markRead, markAllRead, refresh } = notifications
  function change(operation) {
    setError('')
    void operation.catch(() => setError('Could not update notifications. Try again.'))
  }

  return <div className="notice-bell" ref={container}>
    <button type="button" className="site-menu-trigger" ref={trigger} aria-expanded={open} aria-controls={open ? 'recent-notifications' : undefined}
      aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={() => {
        if (!open) refresh()
        setOpen(!open)
      }}>
      <i className="fas fa-bell" aria-hidden="true" />{unread > 0 && <b className="notice-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</b>}
    </button>
    {open && <section id="recent-notifications" className="notice-popover" aria-label="Recent notifications">
      <header><h2>Notifications</h2>{unread > 0 && <button className="notice-inline" type="button" onClick={() => change(markAllRead())}>Mark all as read</button>}</header>
      {(error || notifications.error) && <p role="alert">{error || notifications.error}</p>}
      {!ready && !notifications.error && <p role="status">Loading notifications…</p>}
      {ready && !items.length && <p>No notifications yet.</p>}
      <ul>{items.map((item) => <NotificationItem key={item.id} item={item} onRead={(id) => change(markRead(id))} onOpen={() => setOpen(false)} />)}</ul>
      <Link to="/dashboard/notifications" onClick={() => setOpen(false)}>All notifications →</Link>
    </section>}
  </div>
}

export function AllNotifications() {
  const { logout } = useAuth()
  const { token, revision, unread, items, markRead, markAllRead, remove } = useNotifications()
  const latestId = items[0]?.id
  const [page, setPage] = useState(1)
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('all')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const view = `${status}:${category}:${page}`
  const current = result?.view === view ? result.data : null

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    listNotifications(token, { page, status, category }, controller.signal).then((data) => {
      if (controller.signal.aborted) return
      if (!data.items.length && page > 1) setPage(page - 1)
      else setResult({ view, data })
    }).catch((err) => {
      if (controller.signal.aborted) return
      if (err.response?.status === 401) logout()
      else setError('Could not load notifications. Try again.')
    })
    return () => controller.abort()
    // Logout is only used when the session expires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, page, category, status, view, revision, retry, latestId])

  async function change(operation) {
    if (busy) return
    setBusy(true); setError('')
    try { await operation() }
    catch { setError('Could not update notifications. Try again.') }
    finally { setBusy(false) }
  }

  return <main className="notice-page">
    <div className="notice-heading">
      <div><Link to="/dashboard">← My Account</Link><h1>Notifications</h1></div>
      <button type="button" className="notice-action" disabled={!unread || busy} onClick={() => change(markAllRead)}>Mark all as read</button>
    </div>
    <div className="notice-filters">
      <label>Status<select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); setError('') }}>
        <option value="all">All</option><option value="unread">Unread</option><option value="read">Read</option>
      </select></label>
      <label>Category<select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); setError('') }}>
        <option value="">All categories</option>{Object.entries(notificationCategories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
    </div>
    {error && <p className="notice-error" role="alert">{error} <button className="notice-inline" type="button" onClick={() => { setError(''); setRetry((n) => n + 1) }}>Retry</button></p>}
    {!error && !current && <p role="status">Loading notifications…</p>}
    {current && !current.items.length && <p className="notice-empty">No notifications match these filters.</p>}
    <ul className="notice-history" aria-busy={busy}>{current?.items.map((item) => <NotificationItem key={item.id} item={item}
      onRead={(id) => change(() => markRead(id))} onRemove={(id) => change(() => remove(id))} />)}</ul>
    {current && <NotificationPages page={page} hasMore={current.hasMore} onPage={setPage} />}
  </main>
}

export function NotificationPages({ page, hasMore, onPage }) {
  if (page === 1 && !hasMore) return null
  return <nav className="notice-pagination" aria-label="Notification pages">
    <button type="button" onClick={() => onPage(page - 1)} disabled={page === 1}>Previous</button>
    <span>Page {page}</span><button type="button" onClick={() => onPage(page + 1)} disabled={!hasMore}>Next</button>
  </nav>
}
