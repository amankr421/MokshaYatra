import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { formatDate, formatINR } from '../utils/adminHelpers'
import { bookStandardTour, estimateTour, standardTourOptions } from './api'
import { packagePath } from './catalog'
import { TourPhoto } from './visuals'
import { ChoiceCards, Progress, TravellerCounter, offsetDate, rateText, stays, vehicles } from './PlannerControls'

const errorText = (e) => e.response?.data?.message || 'Could not complete the request. Please try again.'
const currency = (paise) => formatINR(paise / 100)
const steps = ['Trip', 'Travellers', 'Add-ons', 'Price', 'Review']
const unitLabel = { 'person-day': 'person per day', 'room-night': 'room per night' }
const bookingURL = (id) => '/dashboard/bookings/' + encodeURIComponent(id)

export function TourActions({ item, inline = false, enabled }) {
  const url = inline ? '' : packagePath(item.id)
  return <div className="tour-actions hybrid-actions">
    {!item.quoteOnly && enabled === true && <Link className="tour-button" to={url + '#book-tour'}>Book Now</Link>}
    <Link className="tour-button tour-button-outline" to={url + '#request-quote'}>Customize Your Trip</Link>
  </div>
}

export function useStandardTours(enabled = true) {
  const [state, setState] = useState({})
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    standardTourOptions(controller.signal)
      .then(({ packages }) => { if (!controller.signal.aborted) setState({ packages }) })
      .catch(() => { if (!controller.signal.aborted) setState({ error: 'Current booking options could not be loaded.' }) })
    return () => controller.abort()
  }, [enabled])
  return state
}

export function CompareTours({ options, destinations }) {
  const places = new Map(destinations.map((place) => [place.id, place]))
  const serviceNames = { hotel: 'Accommodation', meal: 'Meals', guide: 'Local guide', airport: 'Airport transfers', vehicle: 'Vehicle upgrade', sightseeing: 'Additional sightseeing' }
  const servicePatterns = { hotel: /hotel|accommodation/i, meal: /meals?/i, guide: /guides?/i, airport: /airport/i, vehicle: /vehicle|upgrade/i, sightseeing: /sightseeing/i }
  const list = (entries, checks = false) => <ul className={checks ? 'hybrid-checklist' : undefined}>
    {[...new Set(entries)].map((line) => <li key={line}>{checks && <span aria-hidden="true">✓</span>}{line}</li>)}
  </ul>
  const names = (day) => day.stops.map((id) => places.get(id)?.title).filter(Boolean)
  const extras = (p) => {
    const categories = new Set()
    const labels = new Set()
    for (const extra of p.standard.addons) {
      if (serviceNames[extra.kind]) categories.add(extra.kind)
      else labels.add(extra.label)
    }
    for (const label of p.extras || []) {
      const kind = Object.keys(servicePatterns).find((key) => servicePatterns[key].test(label))
      if (kind) categories.add(kind)
      else labels.add(label)
    }
    return [...Array.from(categories, (kind) => serviceNames[kind]), ...labels]
  }
  const rows = [
    ['Duration & group', (p) => <>{p.duration}<br />1–{p.standard.maxPeople} travellers</>],
    ['Sightseeing', (p) => <>
      {list(p.days.length > 1 ? p.days.flatMap((day) => names(day).slice(0, 2)) : names(p.days[0]).slice(0, 3))}
      <details><summary>Full itinerary</summary>{p.days.map((day, index) => <div key={index}>
        <strong>{day.title}</strong><p>{day.text}</p>{list(names(day))}
      </div>)}</details>
    </>],
    ['Included', (p) => list(p.inclusions, true)],
    ['Optional · paid', (p) => extras(p).length ? list(extras(p)) : '—'],
    ['Not included', (p) => list(p.exclusions)],
  ]
  return <section className="tour-section hybrid-compare" id="compare-tours">
    <div className="tour-heading"><h2>Compare travel packages</h2><p>Standard requests are subject to availability.</p></div>
    {options.error ? <p role="alert">{options.error}</p> : !options.packages ? <p role="status">Loading package comparison…</p>
      : !options.packages.length ? <p>No standard packages are currently listed.</p>
      : <><p className="hybrid-scroll-hint">Swipe to compare all packages →</p>
      <div className="hybrid-scroll" tabIndex={0} role="region" aria-label="Travel package comparison">
        <table><thead><tr><th scope="col">Package details</th>{options.packages.map((p) => <th scope="col" key={p.id}>
          <span className="hybrid-compare-name">{p.title}</span><span className="hybrid-compare-price">{p.pricePaise ? 'From ' + currency(p.pricePaise) : 'Request a quote'}</span>
          {p.pricePaise > 0 && <small>per group</small>}<TourActions item={p} enabled={p.standard.enabled} />
        </th>)}</tr></thead>
          <tbody>{rows.map(([label, field]) => <tr key={label}><th scope="row">{label}</th>{options.packages.map((p) => <td key={p.id}>{field(p)}</td>)}</tr>)}</tbody>
        </table>
      </div></>}
  </section>
}

export function TourPrice({ price, showBreakdown = true }) {
  return <div className="tour-prose">
    {showBreakdown && <dl className="tour-facts">
      {price.items.map((item, index) => <div key={index}><dt>{item.label}{item.quantity > 1 && <small> · {item.quantity} × {currency(item.ratePaise)}</small>}</dt><dd>{currency(item.amountPaise)}</dd></div>)}
      <div><dt>Total</dt><dd><strong>{currency(price.totalPaise)}</strong></dd></div>
    </dl>}
    {!!price.inclusions?.length && <><h4>Included</h4>{Array.isArray(price.inclusions) ? <ul>{price.inclusions.map((line) => <li key={line}>{line}</li>)}</ul> : <p className="tour-preserve-lines">{price.inclusions}</p>}</>}
    {!!price.exclusions?.length && <><h4>Excluded</h4>{Array.isArray(price.exclusions) ? <ul>{price.exclusions.map((line) => <li key={line}>{line}</li>)}</ul> : <p className="tour-preserve-lines">{price.exclusions}</p>}</>}
    {price.terms && <><h4>Booking terms</h4><p className="tour-preserve-lines">{price.terms}</p></>}
  </div>
}

function AddOn({ extra, selection, onChange, travellers }) {
  return <fieldset className="hybrid-addon">
    <label className="tour-check"><input type="checkbox" checked={!!selection} onChange={(e) => onChange(e.target.checked
      ? { id: extra.id, rooms: Math.ceil(travellers / (extra.capacity || 1)), nights: 1, days: 1, transfers: 1 } : null)} />
      <span><strong>{extra.label}</strong><small>{currency(extra.amountPaise)} per {unitLabel[extra.unit] || extra.unit}
        {extra.capacity ? ' · Sleeps ' + extra.capacity : ''}</small></span>
    </label>
    {selection && <div className="tour-form-grid">
      {(extra.kind === 'hotel' ? [['rooms', 'Rooms'], ['nights', 'Nights']] : extra.kind === 'sightseeing' ? [['days', 'Additional days']] : []).map(([key, label]) =>
        <label key={key}>{label}<input type="number" min={key === 'rooms' ? Math.ceil(travellers / extra.capacity) : 1} max={key === 'rooms' ? travellers : 14} required value={selection[key]} onChange={(event) => onChange({ ...selection, [key]: event.target.value === '' ? '' : Number(event.target.value) })} /></label>)}
    </div>}
  </fieldset>
}

function BookingSummary({ item, photo, fields, selected, price }) {
  const people = Number(fields.adults) + Number(fields.children)
  const days = item.days.length + Number(selected.find(({ extra }) => extra.kind === 'sightseeing')?.days || 0)
  const items = price?.items || [
    { label: 'Base package', quantity: 1, amountPaise: item.pricePaise },
    ...selected.map(({ extra, rooms = 1, nights = days, transfers = 1, days: extraDays }) => {
      const billedDays = extra.kind === 'sightseeing' ? extraDays : days
      const quantity = { person: people, room: rooms, night: nights, day: billedDays, transfer: transfers, trip: 1,
        'person-day': people * billedDays, 'room-night': rooms * nights }[extra.unit]
      return { label: extra.label, quantity, amountPaise: extra.amountPaise * quantity }
    }),
  ]
  const total = price?.totalPaise ?? items.reduce((sum, line) => sum + line.amountPaise, 0)
  return <aside className="hybrid-summary" aria-label="Booking summary">
    {photo && <TourPhoto photo={photo} sizes="(max-width: 760px) 90vw, 360px" alt="" />}
    <div className="hybrid-summary-body">
      <p className="tour-kicker">Booking summary</p>
      <h3>{item.title}</h3>
      <p>{fields.date ? formatDate(fields.date) : 'Choose a travel date'} · {people} {people === 1 ? 'traveller' : 'travellers'}</p>
      <dl className="hybrid-summary-lines">
        {items.map((line, index) => <div key={index}><dt>{index === 0 ? 'Base package' : line.label}{line.quantity > 1 && <small> × {line.quantity}</small>}</dt><dd>{currency(line.amountPaise)}</dd></div>)}
        <div className="hybrid-total"><dt>{price ? 'Booking total' : 'Estimated total'}</dt><dd><strong>{currency(total)}</strong></dd></div>
      </dl>
      {!price && <p className="hybrid-summary-note">Confirm your estimate in the Price step.</p>}
      <p className="hybrid-summary-note">Payment opens after the team approves your booking request.</p>
    </div>
  </aside>
}

function StandardWizard({ item, photo, user, token }) {
  const [fields, setFields] = useState({
    date: '', adults: 1, children: 0, name: [user.firstName, user.lastName].join(' '), phone: user.phone || '',
    pickup: '', drop: '', airportPickup: false, airportDrop: false, luggage: 1, notes: '', dietary: '',
  })
  const [services, setServices] = useState({})
  const [step, setStep] = useState(0)
  const [price, setPrice] = useState(null)
  const [finished, setFinished] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const stableKey = useRef(null)
  const heading = useRef(null)
  const setup = item.standard
  const travellers = Number(fields.adults) + Number(fields.children)
  const airportPickup = fields.airportPickup || /airport/i.test(fields.pickup)
  const airportDrop = fields.airportDrop || /airport/i.test(fields.drop)
  const transfers = Number(airportPickup) + Number(airportDrop)
  const airports = setup.addons.filter((extra) => extra.kind === 'airport')
  const activeAirport = services.airport?.id || (airports.length === 1 ? airports[0].id : '')
  const selected = setup.addons.flatMap((extra) => {
    if (extra.kind === 'airport') return transfers && activeAirport === extra.id ? [{ extra, id: extra.id, transfers }] : []
    return services[extra.id] ? [{ ...services[extra.id], extra }] : []
  })
  const currentVehicle = selected.find(({ extra }) => extra.kind === 'vehicle')?.extra
  const currentHotel = selected.find(({ extra }) => extra.kind === 'hotel')
  const changeService = (extra, value) => {
    setPrice(null)
    setServices((current) => {
      const next = { ...current }
      if (value && extra.kind !== 'other') {
        for (const choice of setup.addons) {
          if (choice.kind === extra.kind && (extra.kind !== 'meal' || choice.mealPlan || extra.mealPlan)) delete next[choice.id]
        }
      }
      if (value) next[extra.id] = value
      else delete next[extra.id]
      return next
    })
  }
  const patch = (key, value) => {
    setPrice(null)
    setFields((current) => ({ ...current, [key]: value }))
  }
  const field = (key, numeric = false) => ({ value: fields[key], onChange: (event) => patch(key, numeric && event.target.value !== '' ? Number(event.target.value) : event.target.value) })
  const checked = (key) => ({ checked: fields[key], onChange: (event) => patch(key, event.target.checked) })
  const payload = () => ({ ...fields, airportPickup, airportDrop, services: selected.map(({ extra, ...entry }) => extra.kind === 'hotel'
    ? { ...entry, checkIn: entry.checkIn || fields.date, checkOut: offsetDate(entry.checkIn || fields.date, entry.nights) } : entry), packageId: item.id })
  const goTo = (index) => {
    setStep(index)
    requestAnimationFrame(() => heading.current?.focus())
  }
  async function next(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setStale(false)
    if (step === 1 && !/^\+?[0-9]{7,15}$/.test(fields.phone.replace(/[\s()-]/g, ''))) {
      setError('Enter a valid contact number.')
      event.currentTarget.elements.namedItem('phone')?.focus()
      return
    }
    if (step === 1 && transfers && !airports.length) {
      setError('Airport transfers are unavailable for this package. Choose a different location or customize your trip.')
      return
    }
    if (step < 2 || step === 3) { goTo(step + 1); return }
    setBusy(true)
    try {
      if (step === 2) {
        setPrice(await estimateTour(payload(), token))
        goTo(3)
      } else {
        stableKey.current ||= crypto.randomUUID()
        const result = await bookStandardTour({ ...payload(), acceptTerms: true, requestKey: stableKey.current, priceKey: price.priceKey }, token)
        setFinished(result.bookingId)
      }
    } catch (e) {
      setError(errorText(e))
      setStale(step === 4 && e.response?.status === 409)
    }
    finally { setBusy(false) }
  }
  if (finished) return <div className="tour-form">
    <p className="tour-success" role="status">Request received. The team will check availability before opening payment.</p>
    <Link className="tour-button" to={bookingURL(finished)}>Track booking {finished}</Link>
  </div>
  return <div className="hybrid-wizard-layout"><form className="tour-form hybrid-wizard" onSubmit={next}>
    <Progress labels={steps} step={step} />
    <h3 className="hybrid-step-title" ref={heading} tabIndex={-1}>{['Trip details', 'Traveller and pickup details', 'Choose your services', 'Confirm your price', 'Review your request'][step]}</h3>
    {step === 0 && <div className="tour-form-grid">
      <label>Package<input value={item.title} readOnly /></label>
      <label>Travel date<input type="date" min={setup.earliest} required {...field('date')} /></label>
      <TravellerCounter label="Adults" min={1} max={setup.maxPeople - fields.children} value={fields.adults} onChange={(value) => patch('adults', value)} />
      <TravellerCounter label="Children" min={0} max={setup.maxPeople - fields.adults} value={fields.children} onChange={(value) => patch('children', value)} />
    </div>}
    {step === 1 && <div className="tour-form-grid">
      <label>Traveller name<input required maxLength={120} autoComplete="name" {...field('name')} /></label>
      <label>Contact mobile<input required name="phone" type="tel" maxLength={28} autoComplete="tel" {...field('phone')} /></label>
      <label>Pickup location<input required maxLength={180} {...field('pickup')} /></label>
      <label>Drop-off location<input required maxLength={180} {...field('drop')} /></label>
      <label className="tour-check"><input type="checkbox" {...checked('airportPickup')} checked={airportPickup} disabled={/airport/i.test(fields.pickup)} />Airport pickup</label>
      <label className="tour-check"><input type="checkbox" {...checked('airportDrop')} checked={airportDrop} disabled={/airport/i.test(fields.drop)} />Airport drop-off</label>
      <TravellerCounter label="Standard luggage bags" min={0} max={40} value={fields.luggage} onChange={(value) => patch('luggage', value)} />
      <label>Special arrangements<textarea rows={2} maxLength={650} {...field('notes')} /></label>
    </div>}
    {step === 2 && <>
      <ChoiceCards title="Vehicle" name="standard-vehicle" value={currentVehicle?.id || 'sedan'} onChange={(id) => {
        const extra = setup.addons.find((option) => option.id === id)
        if (extra) changeService(extra, { id })
        else if (currentVehicle) changeService(currentVehicle, null)
      }} choices={[
        { ...vehicles[0], details: setup.vehicleCapacity + ' travellers' + (setup.luggageCapacity != null ? ' · up to ' + setup.luggageCapacity + ' bags' : ''), rate: 'Included' },
        ...setup.addons.filter((extra) => extra.kind === 'vehicle').map((extra) => ({
          ...vehicles.find((vehicle) => vehicle.id === extra.id), id: extra.id, label: extra.label,
          details: extra.capacity + ' travellers' + (extra.luggageCapacity != null ? ' · up to ' + extra.luggageCapacity + ' bags' : ''),
          rate: 'Upgrade ' + rateText(extra) + ' / ' + extra.unit,
        })),
      ]} />
      {setup.addons.some((extra) => extra.kind === 'hotel') && <ChoiceCards title="Optional accommodation" name="standard-stay"
        value={currentHotel?.id || 'none'} onChange={(id) => {
          const extra = setup.addons.find((option) => option.id === id)
          if (extra) changeService(extra, { id, rooms: Math.ceil(travellers / extra.capacity), nights: 1, checkIn: fields.date })
          else if (currentHotel) changeService(currentHotel.extra, null)
        }} choices={[stays[0], ...setup.addons.filter((extra) => extra.kind === 'hotel').map((extra) => ({
          ...stays.find((stay) => stay.id === extra.id), id: extra.id, label: extra.label,
          rate: 'From ' + rateText(extra) + ' / ' + (unitLabel[extra.unit] || extra.unit),
        }))]} />}
      {currentHotel && <>
        <p>Room images represent the category. The team will confirm the property and available facilities.</p>
        <div className="tour-form-grid">
          <TravellerCounter label="Rooms" min={Math.ceil(travellers / currentHotel.extra.capacity)} max={travellers} value={currentHotel.rooms}
            onChange={(rooms) => changeService(currentHotel.extra, { ...services[currentHotel.id], rooms })} />
          <label>Check-in<input type="date" min={fields.date} required value={currentHotel.checkIn || fields.date} onChange={(event) =>
            changeService(currentHotel.extra, { ...services[currentHotel.id], checkIn: event.target.value })} /></label>
          <label>Nights<input type="number" min="1" max={item.days.length + Number(selected.find(({ extra }) => extra.kind === 'sightseeing')?.days || 0)} required value={currentHotel.nights}
            onChange={(event) => changeService(currentHotel.extra, { ...services[currentHotel.id], nights: Number(event.target.value) })} /></label>
          <label>Check-out<input type="date" min={offsetDate(currentHotel.checkIn || fields.date, 1)} required value={offsetDate(currentHotel.checkIn || fields.date, currentHotel.nights)}
            onChange={(event) => changeService(currentHotel.extra, { ...services[currentHotel.id],
              nights: (Date.parse(event.target.value) - Date.parse(currentHotel.checkIn || fields.date)) / 86400000 || 0 })} /></label>
        </div>
      </>}
      {transfers > 0 && (airports.length > 1 ? <label>Airport transfer service<select required value={activeAirport} onChange={(event) => {
        setPrice(null)
        setServices((current) => ({ ...current, airport: { id: event.target.value } }))
      }}><option value="">Choose a transfer service</option>{airports.map((extra) => <option key={extra.id} value={extra.id}>{extra.label} · {currency(extra.amountPaise)} per transfer</option>)}</select></label>
        : <p>{airports[0]?.label} · {transfers} {transfers === 1 ? 'transfer' : 'transfers'} for your selected locations</p>)}
      {transfers > 0 && currentVehicle && <p className="planner-note">Upgraded airport transfers need a <Link to="#request-quote">custom quote</Link>. Choose the sedan for an automatically priced Gaya Airport transfer.</p>}
      {!setup.addons.some((extra) => !['vehicle', 'airport'].includes(extra.kind)) && <p>Use Customize Your Trip to request other arrangements.</p>}
      {setup.addons.filter((extra) => !['vehicle', 'airport', 'hotel'].includes(extra.kind)).map((extra) => <AddOn key={extra.id} extra={extra} selection={services[extra.id]}
        travellers={travellers} onChange={(value) => changeService(extra, value)} />)}
      {selected.some(({ extra }) => extra.kind === 'meal') && <label>Dietary preferences<input maxLength={250} {...field('dietary')} placeholder="Vegetarian by default · add any dietary needs here" /></label>}
      <Link className="tour-arrow" to="/licenses#trip-planner">Vehicle and room photo credits</Link>
    </>}
    {step === 3 && <TourPrice price={price} showBreakdown={false} />}
    {step === 4 && <>
      <h3>{item.title} · {formatDate(fields.date)}</h3>
      <p>{fields.name} · {fields.adults + fields.children} travellers · {fields.phone}</p>
      <p>Pickup {fields.pickup} · Drop-off {fields.drop}</p>
      <TourPrice price={price} showBreakdown={false} />
      <label className="tour-check"><input required type="checkbox" /><span>I accept the booking terms and the <Link to="/booking-policy" target="_blank" rel="noreferrer">booking and cancellation policy</Link>. Payment opens only after approval.</span></label>
    </>}
    {error && <p className="tour-error" role="alert">{error}</p>}
    <div className="tour-actions hybrid-wizard-actions">
      {step > 0 && <button className="tour-button tour-button-outline" type="button" disabled={busy} onClick={() => { setError(''); setStale(false); goTo(step - 1) }}>Back</button>}
      {stale ? <button className="tour-button" type="button" onClick={() => { setPrice(null); setError(''); setStale(false); goTo(2) }}>Recalculate price</button>
        : <button className="tour-button" type="submit" disabled={busy}>{busy ? 'Working…' : step === 4 ? 'Submit booking request' : step === 2 ? 'Calculate price' : step === 3 ? 'Continue to review' : 'Continue'}</button>}
    </div>
  </form><BookingSummary item={item} photo={photo} fields={fields} selected={selected} price={price} /></div>
}

export function StandardTour({ item, options, photo }) {
  const { currentUser, getToken, loading } = useAuth()
  const configured = options.packages?.find((entry) => entry.id === item.id)
  if (item.quoteOnly) return null
  return <section className="hybrid-request-panel">
    <h2>Book this package</h2>
    {options.error ? <p className="tour-error" role="alert">{options.error}</p>
      : !options.packages || loading ? <p role="status">Loading booking options…</p>
        : !configured?.standard.enabled ? <p>Standard booking is currently unavailable. <Link to="#request-quote">Customize your trip</Link> to request availability and pricing.</p>
          : !currentUser ? <Link className="tour-button" to="/login" state={{ returnTo: packagePath(item.id) + '#book-tour' }}>Sign in to request a booking</Link>
            : <StandardWizard key={item.id + ':' + currentUser.email} item={configured} photo={photo} user={currentUser} token={getToken()} />}
  </section>
}
