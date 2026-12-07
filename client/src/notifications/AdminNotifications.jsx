import React, { useEffect, useRef, useState } from 'react'
import { cancelNotificationCampaign, notificationCampaigns, notificationCustomers, notificationHistory, notificationSettings,
  notificationStats, sendNotificationCampaign, setNotificationSetting } from './api'
import { notificationCategories, notificationDate, NotificationPages } from './CustomerNotifications'

const audiences = {
  all: 'All customers', individual: 'Individual customer', pilgrimage: 'Pind Daan customers',
  tourism: 'Tourism customers', pending_payment: 'Customers with pending payments',
}
const initial = { title: '', message: '', category: 'announcement', priority: 'normal', actionUrl: '', audience: 'all', targetId: '', schedule: '' }

function CampaignForm({ execute }) {
  const [draft, setDraft] = useState(initial)
  const [search, setSearch] = useState('')
  const [customers, setCustomers] = useState([])
  const [searched, setSearched] = useState(false)
  const [busy, setBusy] = useState(false)
  const requestId = useRef(null)
  const field = (name) => ({ value: draft[name], onChange: (event) => setDraft((value) => ({ ...value, [name]: event.target.value })) })

  async function lookup() {
    setBusy(true)
    await execute(async () => {
      const { items } = await notificationCustomers(search.trim())
      setCustomers(items)
      setSearched(true)
    })
    setBusy(false)
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    if (!window.confirm(draft.schedule ? `Schedule this notification for ${audiences[draft.audience]}?` : `Send this notification to ${audiences[draft.audience]} now?`)) return
    setBusy(true)
    requestId.current ||= crypto.randomUUID()
    if (await execute(() => sendNotificationCampaign({
      ...draft, id: requestId.current,
      scheduledAt: draft.schedule ? new Date(draft.schedule + ':00+05:30').getTime() : null,
    }), draft.schedule ? 'Notification scheduled.' : 'Notification accepted for delivery.')) {
      setDraft(initial); setSearch(''); setCustomers([]); setSearched(false); requestId.current = null
    }
    setBusy(false)
  }

  return <section>
    <h2>Send a notification</h2>
    <form className="notice-admin-form notice-filters" onSubmit={submit}>
      <label className="notice-wide">Title<input required maxLength={100} {...field('title')} /></label>
      <label className="notice-wide">Message<textarea required maxLength={650} rows={3} {...field('message')} /></label>
      <label>Category<select {...field('category')}>{Object.entries(notificationCategories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Priority<select {...field('priority')}><option value="normal">Normal</option><option value="high">High</option></select></label>
      <label>Recipients<select {...field('audience')}>{Object.entries(audiences).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Send later (IST)<input type="datetime-local" {...field('schedule')} /></label>
      {draft.audience === 'individual' && <>
        <label>Find a customer<input type="search" value={search} maxLength={120} onChange={(e) => setSearch(e.target.value)} /></label>
        <div><button type="button" className="notice-action" disabled={busy || search.trim().length < 2} onClick={lookup}>Search customers</button></div>
        {searched && !customers.length && <p>No customers match that search.</p>}
        <label className="notice-wide">Customer<select required {...field('targetId')}>
          <option value="">Select a customer</option>
          {customers.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.email}</option>)}
        </select></label>
      </>}
      <label className="notice-wide">Internal link (optional)<input maxLength={200} placeholder="/travel-packages" {...field('actionUrl')} /></label>
      <div><button type="submit" className="notice-action" disabled={busy}>{draft.schedule ? 'Schedule notification' : 'Send notification'}</button></div>
    </form>
  </section>
}

export default function AdminNotifications({ sessionExpired }) {
  const [stats, setStats] = useState(null)
  const [settings, setSettings] = useState([])
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [recent, setRecent] = useState(null)
  const [tab, setTab] = useState('campaigns')
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [campaign, setCampaign] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [working, setWorking] = useState(false)
  const session = useRef(sessionExpired)
  useEffect(() => { session.current = sessionExpired }, [sessionExpired])

  function failure(err, fallback) {
    if (err.response?.status === 401) session.current()
    else setError(err.response?.data?.message || fallback)
  }

  async function execute(operation, success) {
    if (working) return false
    setWorking(true); setError(''); setNotice('')
    try {
      await operation()
      if (success) {
        setNotice(success)
        setRevision((value) => value + 1)
      }
      return true
    } catch (err) {
      failure(err, 'Could not save the notification. Try again.')
      return false
    } finally { setWorking(false) }
  }

  useEffect(() => {
    const controller = new AbortController()
    notificationStats(controller.signal).then(setStats).catch((err) => {
      if (!controller.signal.aborted) failure(err, 'Could not load notification totals.')
    })
    return () => controller.abort()
  }, [revision])

  useEffect(() => {
    if (!settingsOpen) return
    const controller = new AbortController()
    notificationSettings(controller.signal).then(({ items }) => setSettings(items)).catch((err) => {
      if (!controller.signal.aborted) failure(err, 'Could not load notification settings.')
    })
    return () => controller.abort()
  }, [settingsOpen, revision])

  useEffect(() => {
    const controller = new AbortController()
    setRecent(null)
    const load = tab === 'campaigns' ? notificationCampaigns : notificationHistory
    load({ page, search, status, category, campaign }, controller.signal).then((data) => {
      if (!controller.signal.aborted) setRecent(data)
    }).catch((err) => {
      if (!controller.signal.aborted) failure(err, 'Could not load notification history.')
    })
    return () => controller.abort()
  }, [tab, page, search, status, category, campaign, revision])

  function showTab(value, selectedCampaign = '') {
    setTab(value); setCampaign(selectedCampaign); setPage(1); setSearch(''); setQuery(''); setStatus(''); setCategory('')
  }

  const campaignView = tab === 'campaigns'
  return <div className="table-card notice-admin">
    {stats && <dl className="notice-stats">
      {[['Total delivered', 'total'], ['Read', 'read'], ['Unread', 'unread'], ['Scheduled or sending', 'scheduled']].map(([label, key]) =>
        <div key={key}><dt>{label}</dt><dd>{stats[key]}</dd></div>)}
    </dl>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="notice-error" role="alert">{error}</p>}
    <CampaignForm execute={execute} />
    <section>
      <details open={settingsOpen} onToggle={(e) => setSettingsOpen(e.currentTarget.open)}>
        <summary>Automatic notification settings</summary>
        <div className="notice-settings">
          {settings.map((item) => <label key={item.kind}>
            <input type="checkbox" checked={!!item.enabled} disabled={working} onChange={(event) => {
              const value = event.target.checked
              execute(async () => {
                await setNotificationSetting(item.kind, value)
                setSettings((items) => items.map((entry) => entry.kind === item.kind ? { ...entry, enabled: value } : entry))
              }, 'Notification setting saved.')
            }} />{item.title}
          </label>)}
        </div>
      </details>
    </section>
    <section>
      <h2>Notification history</h2>
      <div className="notice-item-actions">
        <button type="button" aria-pressed={campaignView} onClick={() => showTab('campaigns')}>Campaigns</button>
        <button type="button" aria-pressed={!campaignView} onClick={() => showTab('delivery')}>Customer deliveries</button>
        <button type="button" onClick={() => { setError(''); setRevision((value) => value + 1) }}>Refresh</button>
      </div>
      <form className="notice-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(query.trim()) }}>
        <label>Search history<input type="search" maxLength={120} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <button type="submit" className="notice-action">Search</button>
        <label>Status<select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">Any status</option>
          {(campaignView ? [['pending', 'Pending'], ['sending', 'Sending'], ['sent', 'Sent'], ['cancelled', 'Cancelled']]
            : [['read', 'Read'], ['unread', 'Unread']]).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        {!campaignView && <label>Category<select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }}>
          <option value="">Any category</option>{Object.entries(notificationCategories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>}
        {campaign && <button type="button" className="notice-inline" onClick={() => showTab('delivery')}>Clear campaign filter</button>}
      </form>
      {!recent && !error && <p role="status">Loading history…</p>}
      {recent?.items.length === 0 && <p>No matching notifications.</p>}
      <ul className="notice-history">
        {recent?.items.map((item) => <li key={item.id} className="notice-item">
          <span className="notice-icon"><i className="fas fa-bell" aria-hidden="true" /></span>
          <div><strong>{item.title}</strong><p>{item.message}</p><div className="notice-meta">
            <span>{notificationCategories[item.category]}</span>{item.priority === 'high' && <strong>High priority</strong>}
            {campaignView ? <>
              <span>{audiences[item.audience]}</span><span>{item.status}</span>
              <time>{notificationDate(item.scheduled_at)}</time><span>{item.read} read / {item.recipients} delivered</span>
            </> : <>
              <span>{item.email}</span><time>{notificationDate(item.created_at)}</time>
              <span>{item.read_at ? `Read ${notificationDate(item.read_at)}` : 'Unread'}{item.deleted_at ? ' · Deleted by customer' : ''}</span>
            </>}
          </div>
          {campaignView && <div className="notice-item-actions">
            {item.recipients > 0 && <button type="button" onClick={() => showTab('delivery', item.id)}>View recipients</button>}
            {item.status === 'pending' && <button type="button" disabled={working} onClick={() => {
              if (window.confirm('Cancel this pending notification?')) execute(() => cancelNotificationCampaign(item.id), 'Scheduled notification cancelled.')
            }}>Cancel</button>}
          </div>}
          </div>
        </li>)}
      </ul>
      {recent && <NotificationPages page={page} hasMore={recent.hasMore} onPage={setPage} />}
    </section>
  </div>
}
