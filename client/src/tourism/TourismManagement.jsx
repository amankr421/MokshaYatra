import React, { useEffect, useState } from 'react'
import { formatDate, formatINR } from '../utils/adminHelpers'
import { updateBookingStatus } from '../services/api'
import { decideAvailability, proposeTourPrice, saveTourBasePrice, saveTourPricing, tourBookings, tourOverview, tourPricing } from './api'
import { TourPrice } from './TourPrice'
import { TourismInbox } from './TourismAdmin'
import { AvailabilityCalendar, DirectCheckoutSettings } from './TourismCheckoutAdmin'
import '../styles/tourism-hybrid.css'

const tabs = { overview: 'Overview', active: 'Active Requests', payments: 'Verify Payments', confirmed: 'Confirmed Bookings', balance: 'Balance Due',
  upcoming: 'Upcoming Trips', calendar: 'Availability Calendar', pricing: 'Pricing and Services',
  enquiries: 'Exceptional Requests and Quotations', history: 'Completed and Cancelled' }
const stages = { requested: 'Awaiting availability', available: 'Approved · payment not requested', offer_pending: 'Revised offer awaiting customer', payment_requested: 'Payment requested',
  rejected: 'Unavailable', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled' }
const kinds = { vehicle: 'Vehicle upgrade', hotel: 'Hotel category', guide: 'Guide', meal: 'Meals', airport: 'Airport transfer',
  sightseeing: 'Additional sightseeing day', other: 'Other service' }
const units = { trip: 'Per trip', person: 'Per person', room: 'Per room', night: 'Per night', day: 'Per day',
  transfer: 'Per transfer', 'person-day': 'Per person per day', 'room-night': 'Per room per night' }
const pricingFields = (item) => ({ enabled: false, maxPeople: 4, vehicleCapacity: 4, leadDays: 1, terms: '', addons: [], ...item.standard })
const baseFields = (item, base) => ({ base, priceApproved: item.priceApproved === true, inclusions: item.inclusions, exclusions: item.exclusions })
const message = (error) => error.response?.data?.message || 'Could not complete the request. Try again.'
const stageFor = (item) => {
  if (['completed', 'cancelled'].includes(item.status)) return stages[item.status]
  if (item.payment.status === 'pending') return 'Transfer awaiting verification'
  if (item.status === 'confirmed') return item.payment.remainingAmount > 0 ? 'Confirmed · balance due' : 'Confirmed · paid'
  if (item.tourismCheckout) return item.tourismCheckout.expires <= Date.now() / 1000
    ? 'Unpaid · hold expired' : 'Awaiting payment · capacity held'
  return stages[item.tourismStage] || 'Awaiting review'
}

function PricingEditor({ item, busy, run }) {
  const [catalog, setCatalog] = useState(item)
  const [draft, setDraft] = useState(() => pricingFields(item))
  const [saved, setSaved] = useState('')
  const [base, setBase] = useState(item.pricePaise == null ? '' : String(item.pricePaise / 100))
  const [savedRules, setSavedRules] = useState(() => JSON.stringify(pricingFields(item)))
  const [savedBase, setSavedBase] = useState(() => JSON.stringify(baseFields(item, base)))
  const dirty = savedRules !== JSON.stringify(draft) || savedBase !== JSON.stringify(baseFields(catalog, base))
  const [samplePeople, setSamplePeople] = useState(2)
  const [sampleService, setSampleService] = useState('')
  const sampleExtra = draft.addons.find((entry) => entry.id === sampleService && entry.enabled)
  const sampleDays = catalog.days.length
  const sampleUnits = sampleExtra && { trip: 1, person: samplePeople, day: sampleExtra.kind === 'sightseeing' ? 1 : sampleDays,
    'person-day': samplePeople * sampleDays, room: Math.ceil(samplePeople / (sampleExtra.capacity || 2)), 'room-night': Math.ceil(samplePeople / (sampleExtra.capacity || 2)),
    transfer: 1, night: 1 }[sampleExtra.unit]
  useEffect(() => {
    if (!dirty) return
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const field = (key, number) => ({ value: draft[key], onChange: (event) => setDraft({ ...draft, [key]: number ? Number(event.target.value) : event.target.value }) })
  function changeAddon(index, change) { setDraft({ ...draft, addons: draft.addons.map((extra, pos) => pos === index ? { ...extra, ...change } : extra) }) }
  return <div className="tour-admin-stack" data-pricing-dirty={dirty}>
    {dirty && <p role="status">You have unsaved pricing changes.</p>}
    <form className="tour-form" onSubmit={(event) => {
      event.preventDefault()
      run(async () => {
        const { data } = await saveTourBasePrice(item.id, { pricePaise: base === '' ? null : Math.round(Number(base) * 100),
          priceApproved: catalog.priceApproved, inclusions: catalog.inclusions.filter((line) => line.trim()),
          exclusions: catalog.exclusions.filter((line) => line.trim()) })
        const updated = { ...catalog, ...data }
        setCatalog(updated); setSavedBase(JSON.stringify(baseFields(updated, base))); setSaved('Package price and terms of inclusion saved.')
      })
    }}>
      <h3>Base package</h3>
      <div className="tour-form-grid">
        <label>Group price in INR<input type="number" min="1" step=".01" value={base} onChange={(e) => setBase(e.target.value)} /></label>
        <label className="tour-check"><input type="checkbox" checked={!!catalog.priceApproved} onChange={(e) => setCatalog({ ...catalog, priceApproved: e.target.checked })} />Approve price for customers</label>
      </div>
      <label>Included services, one per line<textarea rows={4} value={catalog.inclusions.join('\n')}
        onChange={(e) => setCatalog({ ...catalog, inclusions: e.target.value.split('\n') })} /></label>
      <label>Excluded services, one per line<textarea rows={4} value={catalog.exclusions.join('\n')}
        onChange={(e) => setCatalog({ ...catalog, exclusions: e.target.value.split('\n') })} /></label>
      <button className="tour-button" disabled={busy}>Save package price and inclusions</button>
    </form>
    <form className="tour-form" onSubmit={(event) => {
      event.preventDefault()
      run(async () => { await saveTourPricing(item.id, draft); setSavedRules(JSON.stringify(draft)); setSaved('Standard booking rules and rates saved.') })
    }}>
      <h3>Availability and booking rules</h3>
      <label className="tour-check"><input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />Allow standard booking requests for this package</label>
      <div className="tour-form-grid">
        <label>Maximum party size<input type="number" min="1" max="40" required {...field('maxPeople', true)} /></label>
        <label>Standard vehicle seats<input type="number" min="1" max="40" required {...field('vehicleCapacity', true)} /></label>
        <label>Standard vehicle luggage bags<input type="number" min="0" max="40" value={draft.luggageCapacity ?? ''} onChange={(e) =>
          setDraft({ ...draft, luggageCapacity: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
        <label>Minimum advance booking days<input type="number" min="0" max="60" required {...field('leadDays', true)} /></label>
        <label>Maximum advance booking days<input type="number" min={draft.leadDays} max="366" value={draft.maxAdvanceDays ?? 366} onChange={field('maxAdvanceDays', true).onChange} required /></label>
      </div>
      <label>Booking terms<textarea required maxLength={2000} rows={3} {...field('terms')} /></label>
      <h3>Optional services and rates</h3>
      {Object.entries({
        Transportation: ['vehicle', 'airport'], Accommodation: ['hotel'], Guides: ['guide'], Meals: ['meal'], 'Other services': ['sightseeing', 'other'],
      }).map(([group, types]) => draft.addons.some((extra) => types.includes(extra.kind)) && <section className="tour-admin-stack" key={group}>
      <h4>{group}</h4>
      {draft.addons.map((extra, index) => types.includes(extra.kind) && <fieldset className="hybrid-addon" key={extra.indexKey || extra.id + ':' + index}>
        <legend>{extra.enabled ? 'Enabled' : 'Disabled'}</legend>
        <div className="tour-form-grid">
          <label>Service name<input required maxLength={100} value={extra.label} onChange={(e) => changeAddon(index, { label: e.target.value })} /></label>
          <label>Service type<select value={extra.kind} onChange={(e) => {
            const kind = e.target.value
            const unit = { hotel: 'room-night', airport: 'transfer', meal: 'person-day', guide: 'day', sightseeing: 'day' }[kind] || 'trip'
            changeAddon(index, { kind, unit })
          }}>{Object.entries(kinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
          <label>Rate in INR<input value={extra.amountPaise == null ? '' : extra.amountPaise / 100} type="number" min=".01" step=".01"
            onChange={(e) => changeAddon(index, { amountPaise: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100) })} /></label>
          <label>Pricing unit<select value={extra.unit} onChange={(e) => changeAddon(index, { unit: e.target.value })}>
            {Object.entries(units).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
          {['hotel', 'vehicle'].includes(extra.kind) && <label>Capacity<input type="number" value={extra.capacity || 1} min="1" max="40" required onChange={(e) => changeAddon(index, { capacity: Number(e.target.value) })} /></label>}
          {extra.kind === 'vehicle' && <label>Luggage bags<input type="number" min="0" max="40" value={extra.luggageCapacity ?? ''} onChange={(e) =>
            changeAddon(index, { luggageCapacity: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>}
          {extra.kind === 'meal' && <label className="tour-check"><input type="checkbox" checked={!!extra.mealPlan} onChange={(e) =>
            changeAddon(index, { mealPlan: e.target.checked })} />Full meal plan</label>}
          <label className="tour-check"><input type="checkbox" checked={extra.enabled} onChange={(e) => changeAddon(index, { enabled: e.target.checked })} />Enable for standard bookings</label>
        </div>
        <button className="tour-button tour-button-outline" type="button" onClick={() => setDraft({ ...draft, addons: draft.addons.filter((_, pos) => pos !== index) })}>Remove service</button>
      </fieldset>)}</section>)}
      <div className="tour-actions">
        <button className="tour-button tour-button-outline" type="button" disabled={draft.addons.length >= 24} onClick={() => setDraft({
          ...draft, addons: [...draft.addons, { id: crypto.randomUUID(), label: '', kind: 'other', unit: 'trip', amountPaise: null, enabled: false, capacity: 1 }],
        })}>Add optional service</button>
        <button className="tour-button" disabled={busy}>Save booking rules and rates</button>
      </div>
    </form>
    <section className="tour-form" onChange={(event) => event.stopPropagation()}>
      <h3>Sample pricing</h3>
      <div className="tour-form-grid">
        <label>Travellers<input type="number" min="1" max={draft.maxPeople} value={samplePeople} onChange={(e) => setSamplePeople(Number(e.target.value))} /></label>
        <label>Sample optional service<select value={sampleService} onChange={(e) => setSampleService(e.target.value)}>
          <option value="">Base package only</option>{draft.addons.filter((extra) => extra.enabled).map((extra) => <option key={extra.id} value={extra.id}>{extra.label}</option>)}
        </select></label>
      </div>
      <p>{sampleDays} day(s) · {formatINR(Number(base) + ((sampleExtra?.amountPaise || 0) * (sampleUnits || 0) / 100))} indicative total</p>
    </section>
    {saved && <p className="tour-success" role="status">{saved}</p>}
  </div>
}

function Pricing({ run, busy, error }) {
  const [packages, setPackages] = useState(null)
  const [id, setId] = useState('')
  useEffect(() => {
    let active = true
    run(async () => { const data = await tourPricing(); if (active) { setPackages(data.packages); setId(data.packages[0]?.id || '') } })
    return () => { active = false }
  }, [])
  if (!packages) return error ? null : <p role="status">Loading pricing…</p>
  const item = packages.find((entry) => entry.id === id)
  return <><label className="hybrid-pricing-select">Package<select value={id} onChange={(e) => {
    if (document.querySelector('[data-pricing-dirty=true]') && !window.confirm('Discard unsaved pricing changes and switch packages?')) return
    setId(e.target.value)
  }}>
    {packages.map((entry) => <option key={entry.id} value={entry.id}>{entry.title} · {entry.pricePaise ? formatINR(entry.pricePaise / 100) : 'Price pending'} · {entry.standard.enabled ? 'Enabled' : 'Disabled'}</option>)}
  </select></label>{item && <PricingEditor key={id} item={item} run={run} busy={busy} />}</>
}

function BookingList({ queue, revision, reload, run, busy, onOpenBooking, sessionExpired }) {
  const [result, setResult] = useState(null)
  const [selected, setSelected] = useState(null)
  const [filter, setFilter] = useState(queue === 'history' ? 'completed' : queue === 'legacy' ? 'requested' : queue)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    tourBookings({ stage: filter, search, page }, controller.signal).then((value) => {
      if (!controller.signal.aborted) {
        setResult(value)
        setSelected((current) => current ? value.data.find((item) => item.bookingId === current.bookingId) || null : null)
      }
    }).catch((err) => {
      if (controller.signal.aborted) return
      if (err.response?.status === 401) sessionExpired()
      else setError(message(err))
    })
    return () => controller.abort()
  }, [filter, page, search, revision])

  if (selected) {
    const payment = selected.payment
    return <div className="tour-admin-stack hybrid-detail">
      <button className="tour-button tour-button-outline" type="button" onClick={() => setSelected(null)}>Back to list</button>
      <h3>{selected.package.type} · {stageFor(selected)}</h3>
      <p>{selected.bookingId} · {formatDate(selected.travelDate)} · {selected.peopleCount} travellers</p>
      {selected.customerArchivedAt && <p>Removed from My Trips by the customer on {formatDate(selected.customerArchivedAt)}.</p>}
      <p>{selected.name} · {selected.email} · {selected.mobile}</p>
      <dl className="tour-facts">{[
        ['Total', formatINR(selected.package.price)], ['Verified', formatINR(payment.paidAmount || 0)],
        ['Pending verification', formatINR((payment.transfers || []).filter((entry) => entry.status === 'pending').reduce((sum, entry) => sum + entry.amountPaise, 0) / 100)],
        ['Balance', formatINR(payment.remainingAmount || 0)],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {selected.tourismCheckout?.balanceDeadline && payment.remainingAmount > 0 && <p>Balance due {formatDate(selected.tourismCheckout.balanceDeadline)} (India time)</p>}
      {selected.tourismCheckout && !['cancelled', 'completed'].includes(selected.status) && <p>
        {payment.status === 'pending' ? 'Next: verify the submitted transfer.' : selected.status === 'pending' && selected.tourismCheckout.expires <= Date.now() / 1000
          ? 'The unpaid hold expired and its capacity was released.' : payment.remainingAmount > 0 ? 'Waiting for the customer’s payment.' : 'Payment complete.'}
      </p>}
      {selected.tourismTravel && <p>Pickup {selected.tourismTravel.pickup} · Drop-off {selected.tourismTravel.drop} {selected.tourismTravel.notes}</p>}
      {selected.tourismTravel?.dietary && <p>Dietary preferences · {selected.tourismTravel.dietary}</p>}
      {selected.tourismPricing && <TourPrice price={selected.tourismPricing} />}
      {selected.tourismPriceOffer && <p>Revised total <strong>{formatINR(selected.tourismPriceOffer.totalPaise / 100)}</strong> · {selected.tourismPriceOffer.acceptedAt ? 'Accepted' : 'Awaiting acceptance'}<br />{selected.tourismPriceOffer.reason}</p>}
      {selected.status === 'pending' && ['requested', 'available'].includes(selected.tourismStage) && !selected.tourismPriceOffer && <form className="tour-form" key={selected.bookingId} onSubmit={(event) => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        run(async () => {
          await proposeTourPrice(selected.bookingId, { totalPaise: Math.round(Number(fields.get('total')) * 100), reason: fields.get('reason') })
          reload()
        })
      }}>
        <h4>Send a revised price</h4>
        <label>Revised total in INR<input name="total" type="number" min="1" step=".01" required /></label>
        <label>Explain every price change<textarea name="reason" required maxLength={650} rows={3} /></label>
        <button className="tour-button tour-button-outline" disabled={busy}>Send for customer acceptance</button>
      </form>}
      {!!selected.tourismPricing?.selections?.length && <p>Selected services: {selected.tourismPricing.selections.map((extra) => extra.label).join(', ')}</p>}
      <h4>Activity</h4>
      <ol>{[...(selected.tourismActivity || []), ...(selected.statusHistory || [])].map((entry, index) =>
        <li key={index}>{entry.stage === 'offer_accepted' ? 'Revised price accepted' : stages[entry.stage || entry.status] || entry.status} · {formatDate(entry.at || entry.changedAt)}</li>)}</ol>
      <p>Payment {payment.status.replaceAll('_', ' ')} · {formatINR(payment.paidAmount || 0)} verified</p>
      <div className="tour-actions">
        {selected.status === 'pending' && (selected.tourismStage === 'requested' ? <>
          <button type="button" className="tour-button" disabled={busy} onClick={() => run(async () => { await decideAvailability(selected.bookingId, 'available'); reload() })}>Approve availability</button>
          <button type="button" className="tour-button tour-button-outline" disabled={busy} onClick={() => {
            if (window.confirm('Reject this booking request?')) run(async () => { await decideAvailability(selected.bookingId, 'rejected'); reload() })
          }}>Reject request</button>
        </> : selected.tourismStage === 'available' && <button type="button" className="tour-button" disabled={busy}
          onClick={() => run(async () => { await decideAvailability(selected.bookingId, 'payment_requested'); reload() })}>Request payment</button>)}
        {(payment.mode || selected.status === 'confirmed') && <button type="button" className="tour-button tour-button-outline" disabled={busy}
          onClick={() => run(() => onOpenBooking(selected.bookingId))}>{payment.status === 'pending' ? 'Verify payment' : 'Manage payment & trip'}</button>}
        {selected.status === 'confirmed' && new Date(selected.travelDate).toISOString().slice(0, 10) <= new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()) &&
          <button type="button" className="tour-button" disabled={busy} onClick={() => run(async () => { await updateBookingStatus(selected.bookingId, 'completed'); reload() })}>Mark as completed</button>}
      </div>
    </div>
  }
  return <div className="tour-admin-stack">
    <form className="tour-selectors" onSubmit={(e) => { e.preventDefault(); setSearch(query.trim()); setPage(1) }}>
      <label>Search bookings<input type="search" maxLength={100} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
      {['history', 'legacy'].includes(queue) && <label>Stage<select value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1) }}>
        {Object.entries(stages).filter(([id]) => queue === 'history' ? ['completed', 'cancelled'].includes(id) : ['requested', 'available', 'offer_pending', 'payment_requested', 'rejected'].includes(id))
          .map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>}
      <button className="tour-button tour-button-outline">Search</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {!result && !error && <p role="status">Loading bookings…</p>}
    {result?.data.length === 0 && <p>No tourism bookings match.</p>}
    <ul className="hybrid-records">{result?.data.map((item) => <li key={item.bookingId}><div><strong>{item.package.type}</strong>
      <p><span className="tour-status-badge">{stageFor(item)}</span></p>
      <p>{item.bookingId} · {item.name} · {formatDate(item.travelDate)}</p>
      <p>{formatINR(item.package.price)} total · {formatINR(item.payment.paidAmount || 0)} verified · {formatINR(item.payment.remainingAmount || 0)} due</p></div>
      <div className="tour-actions">
        <button type="button" className="tour-button tour-button-outline" onClick={() => setSelected(item)}>Review booking</button>
        {item.payment.status === 'pending' && <button type="button" className="tour-button" disabled={busy}
          onClick={() => run(() => onOpenBooking(item.bookingId))}>Verify payment</button>}
      </div></li>)}</ul>
    {result && (page > 1 || page * result.limit < result.total) && <nav className="enquiry-pagination" aria-label="Tourism booking pages">
      <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span>
      <button type="button" disabled={page * result.limit >= result.total} onClick={() => setPage(page + 1)}>Next</button></nav>}
  </div>
}

export default function TourismManagement({ sessionExpired, onOpenBooking, bookingRevision }) {
  const [tab, setTab] = useState('overview')
  const [exception, setException] = useState('enquiries')
  const [stats, setStats] = useState(null)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reload = () => setRevision((value) => value + 1)
  async function run(operation) {
    if (busy) return
    setBusy(true); setError('')
    try { await operation() } catch (e) { if (e.response?.status === 401) sessionExpired(); else setError(message(e)) }
    finally { setBusy(false) }
  }
  useEffect(() => {
    if (tab !== 'overview') return
    const controller = new AbortController()
    tourOverview(controller.signal).then((data) => { if (!controller.signal.aborted) setStats(data) })
      .catch((e) => { if (controller.signal.aborted) return; if (e.response?.status === 401) sessionExpired(); else setError(message(e)) })
    return () => controller.abort()
  }, [tab, revision, bookingRevision])

  return <section className="table-card admin-inset tour-admin-stack hybrid-management">
    <div className="tour-editor-tabs" role="group" aria-label="Tourism management sections">
      {Object.entries(tabs).map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id}
        disabled={busy} onClick={() => { setTab(id); setError('') }}>{label}</button>)}
    </div>
    {error && <p className="tour-error" role="alert">{error}</p>}
    {tab === 'overview' && (stats ? <dl className="hybrid-stats">
      {Object.entries({ enquiries: 'Exceptional requests', payments: 'Verify payments', confirmed: 'Confirmed bookings',
        balance: 'Balance due', upcoming: 'Upcoming trips', completed: 'Completed', cancelled: 'Cancelled' }).map(([key, label]) =>
        <div key={key}><dt><button type="button" className="tour-arrow" onClick={() => setTab(['completed', 'cancelled'].includes(key) ? 'history' : key)}>{label}</button></dt><dd>{stats[key]}</dd></div>)}</dl> : !error && <p role="status">Loading tourism overview…</p>)}
    {tab === 'enquiries' && <><div className="tour-editor-tabs" role="group" aria-label="Exceptional requests">
      {Object.entries({ enquiries: 'Enquiries', quotes: 'Quotations', legacy: 'Earlier booking requests' }).map(([id, label]) => <button type="button"
        key={id} aria-pressed={exception === id} onClick={() => setException(id)}>{label}</button>)}
    </div>
      {exception !== 'legacy' && <TourismInbox key={exception} quotations={exception === 'quotes'} sessionExpired={sessionExpired} onOpenBooking={onOpenBooking} bookingRevision={bookingRevision} />}
    </>}
    {(['active', 'payments', 'confirmed', 'balance', 'upcoming', 'history'].includes(tab) || (tab === 'enquiries' && exception === 'legacy')) &&
      <BookingList key={tab} queue={tab === 'enquiries' ? 'legacy' : tab} revision={revision + bookingRevision}
      reload={reload} busy={busy} run={run} onOpenBooking={onOpenBooking} sessionExpired={sessionExpired} />}
    {tab === 'pricing' && <><Pricing run={run} busy={busy} error={error} /><DirectCheckoutSettings run={run} busy={busy} /></>}
    {tab === 'calendar' && <AvailabilityCalendar run={run} busy={busy} />}
  </section>
}
