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
  account: 'fa-user', booking: 'fa-suitcase', payment: 'fa-credit-card', enquiry: 'fa-envelope-open',
  tourism: 'fa-compass', reminder: 'fa-clock', security: 'fa-shield-alt', announcement: 'fa-bullhorn', festival: 'fa-sun', offer: 'fa-tag',
}
const zone = 'Asia/Kolkata'
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone })
const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
export const notificationDate = (value) => dateTime.format(new Date(value))

function dayGroup(at, now) {
  const day = calendar.format(at)
  if (day === calendar.format(now)) return 'Today'
  return day === calendar.format(now - 86400000) ? 'Yesterday' : 'Earlier'
}

function relativeTime(at, now) {
  const minutes = Math.max(0, Math.floor((now - at) / 60000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return relative.format(-minutes, 'minute')
  const day = dayGroup(at, now)
  if (day === 'Today') return relative.format(-Math.floor(minutes / 60), 'hour')
  if (day === 'Yesterday') return 'Yesterday'
  return notificationDate(at)
}

export function NoticeIcon({ category, icon = icons[category] || 'fa-bell' }) {
  return <span className="notice-icon" data-category={category}><i className={'fas ' + icon} aria-hidden="true" /></span>
}

export function NoticeState({ type, title, message, onRetry }) {
  if (type === 'loading') return <div className="notice-state" role="status">
    <span className="notice-loader" aria-hidden="true" /> <strong>{title || 'Loading notifications…'}</strong>
  </div>
  return <div className="notice-state" role={type === 'error' ? 'alert' : undefined}>
    <NoticeIcon icon={type === 'error' ? 'fa-exclamation' : 'fa-bell'} />
    <strong>{title}</strong>{message && <p>{message}</p>}
    {onRetry && <button className="notice-text-button" type="button" onClick={onRetry}>Try again</button>}
  </div>
}

function actionLabel(item) {
  const link = item.action_url
  if (link.includes('#receipt-')) return 'View receipt'
  if (link.includes('section=payment')) return 'View payment'
  if (link.includes('/bookings/')) return 'View booking'
  if (link.includes('my-tours')) return 'View travel enquiry'
  if (link.includes('my-enquiries')) return 'View enquiry'
  if (link.includes('testimonials')) return 'Share feedback'
  if (link.includes('#contact')) return 'Contact support'
  return 'Open details'
}

function NotificationRow({ item, now, onRead, onRemove, onOpen, busy }) {
  const unread = !item.read_at
  const open = () => { if (unread) onRead(item.id); onOpen?.() }
  return <li className="notice-item" data-unread={unread}>
    <NoticeIcon category={item.category} />
    <div className="notice-copy">
      <div className="notice-row-heading">
        {item.action_url && !onRemove
          ? <Link className="notice-title notice-row-link" to={item.action_url} onClick={open}>{item.title}</Link>
          : <strong className="notice-title">{item.title}</strong>}
        {unread && <span className="notice-dot"><span className="notice-sr-only">Unread</span></span>}
      </div>
      <p>{item.message}</p>
      <div className="notice-meta">
        <time dateTime={new Date(item.created_at).toISOString()} title={notificationDate(item.created_at)}>{relativeTime(item.created_at, now)}</time>
        {onRemove && <span>{notificationCategories[item.category]}</span>}
        {item.priority === 'high' && <span className="notice-priority">High priority</span>}
      </div>
      {onRemove && item.action_url && <Link className="notice-link" to={item.action_url} onClick={open}>{actionLabel(item)} <i className="fas fa-arrow-right" aria-hidden="true" /></Link>}
      {!onRemove && !item.action_url && unread && <button type="button" className="notice-text-button" onClick={() => onRead(item.id)}>Mark as read</button>}
    </div>
    {onRemove && <div className="notice-row-actions">
      {unread && <button type="button" disabled={busy} title="Mark as read" aria-label={'Mark as read: ' + item.title} onClick={() => onRead(item.id)}><i className="fas fa-check" aria-hidden="true" /></button>}
      <button type="button" disabled={busy} title="Delete notification" aria-label={'Delete notification: ' + item.title} onClick={() => onRemove(item.id)}><i className="fas fa-trash-alt" aria-hidden="true" /></button>
    </div>}
  </li>
}

const statuses = { all: 'All', unread: 'Unread', read: 'Read' }
export function NoticeFilters({ options, value, onChange, label }) {
  return <div className="notice-tabs" role="group" aria-label={label}>
    {Object.entries(options).map(([id, name]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}
  </div>
}

export function NotificationBell({ dismiss = false }) {
  const notifications = useNotifications()
  const container = useRef(null)
  const trigger = useRef(null)
  const { key } = useLocation()
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState('all')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [unreadList, setUnreadList] = useState(null)
  const token = notifications?.token
  const latestId = notifications?.items[0]?.id
  const revision = notifications?.revision

  useEffect(() => { setOpen(false); setStatus('all'); setError('') }, [key])
  useEffect(() => { if (dismiss) setOpen(false) }, [dismiss])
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
  useEffect(() => {
    if (!open || status !== 'unread' || !token) return
    const controller = new AbortController()
    setUnreadList(null)
    listNotifications(token, { status: 'unread', page: 1 }, controller.signal)
      .then(({ items }) => { if (!controller.signal.aborted) setUnreadList(items.slice(0, 6)) })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load unread notifications.') })
    return () => controller.abort()
  }, [open, status, token, latestId, revision])

  if (!token) return null
  const { unread, items, ready, markRead, markAllRead, refresh } = notifications
  const list = status === 'unread' ? unreadList : ready ? items : null
  const failure = error || (status === 'all' && notifications.error)
  async function change(operation) {
    setError(''); setBusy(true)
    try { await operation() } catch { setError('Could not update notifications.') }
    finally { setBusy(false) }
  }

  return <div className="notice-bell" ref={container}>
    <button type="button" className="notice-trigger" ref={trigger} aria-expanded={open} aria-controls={open ? 'recent-notifications' : undefined}
      aria-label={unread ? 'Notifications, ' + unread + ' unread' : 'Notifications'} onClick={() => {
        if (!open && (!ready || notifications.error)) refresh()
        setOpen(!open); setError('')
      }}>
      <i className="far fa-bell" aria-hidden="true" />{unread > 0 && <b className="notice-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</b>}
    </button>
    {open && <section id="recent-notifications" className="notice-popover" aria-labelledby="recent-notifications-title">
      <header className="notice-popover-header"><div><h2 id="recent-notifications-title">Notifications</h2><span className="notice-count">{unread} unread</span></div>
        <button className="notice-text-button" type="button" disabled={!unread || busy} onClick={() => change(markAllRead)}>Mark all as read</button>
      </header>
      <NoticeFilters options={{ all: 'All', unread: 'Unread' }} value={status} label="Recent notification filter" onChange={(value) => { setError(''); setStatus(value) }} />
      <div className="notice-popover-list">
        {failure && <NoticeState type="error" title={failure} onRetry={() => { setError(''); refresh() }} />}
        {!failure && !list && <NoticeState type="loading" />}
        {!failure && list?.length === 0 && <NoticeState title={status === 'unread' ? 'You’re all caught up' : 'No notifications yet'} message={status === 'unread' ? 'There are no unread updates.' : 'Booking, payment and enquiry updates will appear here.'} />}
        {list?.length > 0 && <ul>{list.map((item) => <NotificationRow key={item.id} item={item} now={Date.now()} onRead={(id) => change(() => markRead(id))} onOpen={() => setOpen(false)} />)}</ul>}
      </div>
      <Link className="notice-popover-footer" to="/dashboard/notifications" onClick={() => setOpen(false)}>View all notifications <i className="fas fa-arrow-right" aria-hidden="true" /></Link>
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
  const view = status + ':' + category + ':' + page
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
      else setError('Could not load notifications.')
    })
    return () => controller.abort()
  }, [token, page, category, status, view, revision, retry, latestId]) // The logout handler is only needed if the session expires.

  async function change(operation) {
    if (busy) return
    setBusy(true); setError('')
    try { await operation() }
    catch { setError('Could not update notifications.') }
    finally { setBusy(false) }
  }

  const now = Date.now()
  const groups = Object.groupBy([...(current?.items || [])].sort((a, b) => b.created_at - a.created_at || b.id - a.id), (item) => dayGroup(item.created_at, now))
  return <main className="notice-page">
    <Link className="notice-link notice-back" to="/dashboard"><i className="fas fa-arrow-left" aria-hidden="true" /> My Account</Link>
    <header className="notice-heading">
      <div><h1>Notifications</h1><span className="notice-count" aria-live="polite">{unread} unread</span></div>
      <button type="button" className="notice-action" disabled={!unread || busy} onClick={() => change(markAllRead)}><i className="fas fa-check-double" aria-hidden="true" /> Mark all as read</button>
    </header>
    <div className="notice-history">
      <div className="notice-history-filters">
        <NoticeFilters value={status} options={statuses} label="Notification status" onChange={(value) => { setStatus(value); setPage(1); setError('') }} />
        <label className="notice-field">Category<select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); setError('') }}>
          <option value="">All categories</option>{Object.entries(notificationCategories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
      </div>
      {error && <NoticeState type="error" title={error} onRetry={() => { setError(''); setRetry((n) => n + 1) }} />}
      {!error && !current && <NoticeState type="loading" />}
      {current?.items.length === 0 && <NoticeState title={status === 'unread' && !category ? 'You’re all caught up' : 'No notifications found'} message={status === 'all' && !category ? 'Your booking, payment and enquiry updates will appear here.' : 'Try choosing a different filter.'} />}
      <div aria-busy={busy}>
        {['Today', 'Yesterday', 'Earlier'].map((group) => groups[group] && <section className="notice-day" key={group} aria-label={group}>
          <h2>{group}</h2><ul>{groups[group].map((item) => <NotificationRow key={item.id} item={item} now={now} busy={busy}
            onRead={(id) => change(() => markRead(id))} onRemove={(id) => change(() => remove(id))} />)}</ul>
        </section>)}
      </div>
      {current && <NotificationPages page={page} hasMore={current.hasMore} onPage={setPage} />}
    </div>
  </main>
}

export function NotificationPages({ page, hasMore, onPage }) {
  if (page === 1 && !hasMore) return null
  return <nav className="notice-pagination" aria-label="Notification pages">
    <button type="button" className="notice-secondary" onClick={() => onPage(page - 1)} disabled={page === 1}>Previous</button>
    <span>Page {page}</span><button type="button" className="notice-secondary" onClick={() => onPage(page + 1)} disabled={!hasMore}>Next</button>
  </nav>
}
