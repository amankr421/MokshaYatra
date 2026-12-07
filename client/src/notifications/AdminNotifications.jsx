import React, { useEffect, useRef, useState } from 'react'
import { cancelNotificationCampaign, notificationCampaigns, notificationCustomers, notificationHistory, notificationRecipientCount,
  notificationSettings, notificationStats, sendNotificationCampaign, setNotificationSetting } from './api'
import { notificationCategories, notificationDate, NoticeFilters, NoticeIcon, NoticeState, NotificationPages } from './CustomerNotifications'

const audiences = {
  all: 'All customers', individual: 'Individual customer', pilgrimage: 'Pind Daan customers',
  tourism: 'Tourism customers', pending_payment: 'Customers with pending payments',
}
const initial = { title: '', message: '', category: 'announcement', priority: 'normal', actionUrl: '', audience: '', targetId: '', schedule: '' }
const sections = { send: 'Send Notification', settings: 'Automatic Settings', scheduled: 'Scheduled Notifications', history: 'Notification History' }
const stateLabels = { pending: 'Pending', sending: 'Sending', sent: 'Sent', cancelled: 'Cancelled', read: 'Read', unread: 'Unread' }
const formatter = new Intl.NumberFormat('en-IN')

function CategoryOptions() {
  return Object.entries(notificationCategories).map(([id, label]) => <option key={id} value={id}>{label}</option>)
}

function CampaignForm({ execute, error, working, clearError }) {
  const [draft, setDraft] = useState(initial)
  const [search, setSearch] = useState('')
  const [customers, setCustomers] = useState([])
  const [searched, setSearched] = useState(false)
  const [review, setReview] = useState(null)
  const dialog = useRef(null)
  const requestId = useRef(null)
  const field = (name) => ({ value: draft[name], onChange: (event) => {
    const value = event.target.value
    setDraft((current) => ({ ...current, [name]: value, ...(name === 'audience' ? { targetId: '' } : {}) }))
    requestId.current = null
  } })

  useEffect(() => {
    if (review && !dialog.current.open) dialog.current.showModal()
  }, [review])

  async function lookup() {
    await execute(async () => {
      const { items } = await notificationCustomers(search.trim())
      setCustomers(items)
      setSearched(true)
      setDraft((value) => ({ ...value, targetId: items.some((item) => item.id === value.targetId) ? value.targetId : '' }))
    })
  }

  async function preview(event) {
    event.preventDefault()
    if (working) return
    await execute(async () => {
      const { count } = await notificationRecipientCount(draft.audience, draft.targetId || undefined)
      setReview({ count, scheduledAt: draft.schedule ? new Date(draft.schedule + ':00+05:30').getTime() : null })
    })
  }

  async function send() {
    if (!review?.count || working) return
    requestId.current ||= crypto.randomUUID()
    const { schedule, ...fields } = draft
    if (await execute(() => sendNotificationCampaign({
      ...fields, id: requestId.current, scheduledAt: review.scheduledAt,
    }), schedule ? 'Notification scheduled.' : 'Notification accepted for delivery.')) {
      dialog.current.close()
      setDraft(initial); setSearch(''); setCustomers([]); setSearched(false); requestId.current = null
    }
  }

  const target = customers.find((item) => item.id === draft.targetId)
  return <section className="notice-admin-panel" aria-labelledby="notice-compose">
    <header className="notice-panel-heading"><h2 id="notice-compose">Send a notification</h2><p>Choose who should receive it, then review the message before sending.</p></header>
    <form className="notice-admin-form" onSubmit={preview}>
      <label className="notice-field notice-wide">Title<input required maxLength={100} placeholder="e.g. A travel update for Gaya Ji" {...field('title')} /></label>
      <label className="notice-field notice-wide">Message<textarea required maxLength={650} rows={4} placeholder="Write the message customers will see" {...field('message')} /></label>
      <label className="notice-field">Category<select {...field('category')}><CategoryOptions /></select></label>
      <label className="notice-field">Priority<select {...field('priority')}><option value="normal">Normal</option><option value="high">High</option></select></label>
      <label className="notice-field">Recipients<select required {...field('audience')}>
        <option value="" disabled>Choose recipients</option>{Object.entries(audiences).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <label className="notice-field"><span>Send later <span className="notice-field-hint">· IST, optional</span></span><input type="datetime-local" {...field('schedule')} /></label>
      {draft.audience === 'individual' && <div className="notice-wide notice-recipient">
        <div className="notice-search">
          <label className="notice-field">Find a customer<input type="search" value={search} maxLength={120} onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (search.trim().length >= 2 && !working) lookup() } }} /></label>
          <button type="button" className="notice-secondary" disabled={working || search.trim().length < 2} onClick={lookup}>Find customer</button>
        </div>
        {searched && !customers.length && <p role="status">No customers match that search.</p>}
        <label className="notice-field">Customer<select required {...field('targetId')}>
          <option value="">Select a customer</option>
          {customers.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.email}</option>)}
        </select></label>
      </div>}
      <label className="notice-field notice-wide"><span>Internal link <span className="notice-field-hint">· Optional</span></span><input maxLength={200} placeholder="/travel-packages" {...field('actionUrl')} /></label>
      <div className="notice-wide notice-form-footer"><button type="submit" className="notice-action" disabled={working || !draft.audience}><i className="fas fa-eye" aria-hidden="true" /> Review notification</button></div>
    </form>
    <dialog ref={dialog} className="notice-dialog" aria-labelledby="notice-preview-title"
      onCancel={(event) => { if (working) event.preventDefault() }} onClose={() => { setReview(null); clearError() }}>
      {review && <div>
        <header className="notice-dialog-heading"><h2 id="notice-preview-title">Review notification</h2><button type="button" className="notice-icon-button" aria-label="Close preview" disabled={working} onClick={() => dialog.current.close()}><i className="fas fa-times" aria-hidden="true" /></button></header>
        <div className="notice-review"><NoticeIcon category={draft.category} /><div className="notice-copy"><strong className="notice-title">{draft.title}</strong><p>{draft.message}</p>
          <div className="notice-meta"><span>{notificationCategories[draft.category]}</span>{draft.priority === 'high' && <span className="notice-priority">High priority</span>}</div>
          {draft.actionUrl && <span className="notice-link">{draft.actionUrl}</span>}
        </div></div>
        <dl className="notice-review-summary">
          <div><dt>Recipients</dt><dd><strong>{formatter.format(review.count)} {review.count === 1 ? 'customer' : 'customers'}</strong> · {target?.email || audiences[draft.audience]}</dd></div>
          <div><dt>Delivery</dt><dd>{review.scheduledAt ? notificationDate(review.scheduledAt) + ' IST' : 'Send now'}</dd></div>
        </dl>
        {draft.audience !== 'individual' && <p className="notice-field-hint">The audience count reflects current eligibility and can change before delivery.</p>}
        {error && <p className="notice-error" role="alert">{error}</p>}
        <div className="notice-form-footer">
          <button type="button" className="notice-secondary" disabled={working} onClick={() => dialog.current.close()}>Back to edit</button>
          <button type="button" className="notice-action" disabled={working || !review.count} onClick={send}>{review.scheduledAt ? 'Confirm schedule' : 'Confirm send'}</button>
        </div>
      </div>}
    </dialog>
  </section>
}

function AutomaticSettings({ items, working, onChange }) {
  const groups = Object.groupBy(items, (item) => item.category === 'security' ? 'account' : item.category)
  return <section className="notice-admin-panel" aria-labelledby="notice-auto">
    <header className="notice-panel-heading"><h2 id="notice-auto">Automatic settings</h2><p>Choose which account and trip updates send a notification.</p></header>
    {!items.length && <NoticeState type="loading" title="Loading automatic settings…" />}
    <div className="notice-settings">
      {['account', 'booking', 'payment', 'enquiry', 'tourism', 'reminder'].map((category) => groups[category] && <section className="notice-settings-group" key={category}>
        <h3><NoticeIcon category={category} />{category === 'account' ? 'Account & security' : notificationCategories[category]}</h3>
        <ul>{groups[category].map((item) => {
          const critical = item.kind === 'password_changed'
          return <li key={item.kind}><label>
            <span>{item.title}{critical && <small>{item.enabled ? 'Required security alert' : 'Required · enable to restore this alert'}</small>}</span>
            <input type="checkbox" role="switch" className="notice-switch" checked={!!item.enabled} disabled={working || (critical && !!item.enabled)} onChange={(event) => onChange(item.kind, event.target.checked)} />
          </label></li>
        })}</ul>
      </section>)}
    </div>
  </section>
}

function DeliveryRow({ item, campaign, showRecipients, cancel, working }) {
  const status = campaign ? item.status : item.read_at ? 'read' : 'unread'
  return <li className="notice-item notice-delivery">
    <NoticeIcon category={item.category} />
    <div className="notice-copy">
      <div className="notice-row-heading"><strong className="notice-title">{item.title}</strong><span className="notice-status" data-status={status}>{stateLabels[status]}</span></div>
      <p>{item.message}</p>
      <div className="notice-meta">
        <span>{notificationCategories[item.category]}</span>
        {item.priority === 'high' && <span className="notice-priority">High priority</span>}
        <time>{notificationDate(campaign ? item.scheduled_at : item.created_at)}</time>
      </div>
      <div className="notice-delivery-detail">
        {campaign ? <><span>{audiences[item.audience]}</span><span><strong>{item.recipients}</strong> delivered · <strong>{item.read}</strong> read</span></>
          : <><span>{item.email}</span>{item.read_at && <span>Read {notificationDate(item.read_at)}</span>}{item.deleted_at && <span>Deleted by customer</span>}</>}
      </div>
    </div>
    {campaign && <div className="notice-delivery-actions">
      {item.recipients > 0 && <button type="button" className="notice-secondary" onClick={() => showRecipients(item.id)}>View recipients</button>}
      {item.status === 'pending' && <button type="button" className="notice-text-button" disabled={working} onClick={() => cancel(item.id)}>Cancel schedule</button>}
    </div>}
  </li>
}

export default function AdminNotifications({ sessionExpired }) {
  const [stats, setStats] = useState(null)
  const [settings, setSettings] = useState([])
  const [section, setSection] = useState('send')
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
      failure(err, 'Could not complete the request. Try again.')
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
    if (section !== 'settings') return
    const controller = new AbortController()
    notificationSettings(controller.signal).then(({ items }) => setSettings(items)).catch((err) => {
      if (!controller.signal.aborted) failure(err, 'Could not load notification settings.')
    })
    return () => controller.abort()
  }, [section, revision])

  const scheduled = section === 'scheduled'
  const campaignView = scheduled || tab === 'campaigns'
  useEffect(() => {
    if (!scheduled && section !== 'history') return
    const controller = new AbortController()
    setRecent(null)
    const load = campaignView ? notificationCampaigns : notificationHistory
    load({ page, search, status: scheduled && !status ? 'active' : status, category, campaign }, controller.signal).then((data) => {
      if (controller.signal.aborted) return
      if (!data.items.length && page > 1) setPage(page - 1)
      else setRecent(data)
    }).catch((err) => {
      if (!controller.signal.aborted) failure(err, 'Could not load notifications.')
    })
    return () => controller.abort()
  }, [section, scheduled, campaignView, page, search, status, category, campaign, revision])

  function openSection(value, view = 'campaigns', id = '') {
    setSection(value); setTab(view); setCampaign(id); setPage(1); setRecent(null)
    setSearch(''); setQuery(''); setStatus(''); setCategory(''); setError(''); setNotice('')
  }
  const refresh = () => { setError(''); setRevision((value) => value + 1) }
  function toggleSetting(kind, enabled) {
    execute(async () => {
      await setNotificationSetting(kind, enabled)
      setSettings((items) => items.map((entry) => entry.kind === kind ? { ...entry, enabled } : entry))
    }, 'Notification setting saved.')
  }
  function cancel(id) {
    if (window.confirm('Cancel this pending notification?')) execute(() => cancelNotificationCampaign(id), 'Scheduled notification cancelled.')
  }
  const filters = scheduled ? ['pending', 'sending'] : campaignView ? ['pending', 'sending', 'sent', 'cancelled'] : ['read', 'unread']

  return <div className="notice-admin">
    <dl className="notice-stats">
      {[['Delivered', 'total', 'fa-paper-plane'], ['Read', 'read', 'fa-check-double'], ['Unread', 'unread', 'fa-envelope'], ['Scheduled or sending', 'scheduled', 'fa-clock']].map(([label, key, icon]) =>
        <div key={key}><NoticeIcon icon={icon} /><div><dt>{label}</dt><dd>{stats ? formatter.format(stats[key]) : '—'}</dd></div></div>)}
    </dl>
    <div className="notice-admin-nav"><NoticeFilters options={sections} value={section} label="Notification administration" onChange={(value) => { if (value !== section) openSection(value) }} /></div>
    {notice && <p className="notice-success" role="status">{notice}</p>}
    {error && <p className="notice-error" role="alert">{error} {section !== 'send' && <button className="notice-text-button" type="button" onClick={refresh}>Try again</button>}</p>}
    <div hidden={section !== 'send'}><CampaignForm execute={execute} error={error} working={working} clearError={() => setError('')} /></div>
    {section === 'settings' && <AutomaticSettings items={settings} working={working} onChange={toggleSetting} />}
    {(scheduled || section === 'history') && <section className="notice-admin-panel" aria-labelledby="notice-deliveries">
      <header className="notice-panel-heading notice-panel-line"><div><h2 id="notice-deliveries">{scheduled ? 'Scheduled notifications' : 'Notification history'}</h2>
        <p>{scheduled ? 'Review pending deliveries and cancel future sends.' : 'Track campaigns and see who received or read each notification.'}</p></div>
        <button type="button" className="notice-secondary" onClick={refresh}><i className="fas fa-sync-alt" aria-hidden="true" /> Refresh</button>
      </header>
      {!scheduled && <div className="notice-subnav"><NoticeFilters options={{ campaigns: 'Campaigns', delivery: 'Customer deliveries' }} value={tab} label="History views" onChange={(view) => { if (view !== tab) openSection('history', view) }} /></div>}
      <form className="notice-admin-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(query.trim()) }}>
        <div className="notice-search">
          <label className="notice-field">Search<input type="search" maxLength={120} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          <button type="submit" className="notice-secondary">Search</button>
        </div>
        <label className="notice-field">Status<select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">{scheduled ? 'All scheduled' : 'Any status'}</option>
          {filters.map((id) => <option key={id} value={id}>{stateLabels[id]}</option>)}
        </select></label>
        {!campaignView && <label className="notice-field">Category<select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }}>
          <option value="">Any category</option><CategoryOptions />
        </select></label>}
        {campaign && <button type="button" className="notice-text-button" onClick={() => openSection('history', 'delivery')}>Clear campaign filter</button>}
      </form>
      {!recent && !error && <NoticeState type="loading" />}
      {recent?.items.length === 0 && <NoticeState title={scheduled && !search && !status ? 'No scheduled notifications' : 'No matching notifications'} />}
      <ul className="notice-admin-list">{recent?.items.map((item) => <DeliveryRow key={item.id} item={item} campaign={campaignView}
        showRecipients={(id) => openSection('history', 'delivery', id)} cancel={cancel} working={working} />)}</ul>
      {recent && <NotificationPages page={page} hasMore={recent.hasMore} onPage={setPage} />}
    </section>}
  </div>
}
