import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { formatDate, formatINR } from '../utils/adminHelpers'
import { bookStandardTour, estimateTour, standardTourOptions } from './api'
import { packagePath } from './catalog'
import { TourPhoto } from './visuals'
import CheckoutChoices from './CheckoutChoices'
import { TourPrice } from './TourPrice'
import { useBooking } from '../context/BookingContext'
import { ChoiceCards, Progress, TravellerCounter, offsetDate, rateText, stays, vehicles } from './PlannerControls'
import { BookingIssues, TravelCalendar, choiceStatus, focusBookingField, useBookingDraft } from './BookingValidation'

const errorText = (e) => e.response?.data?.message || 'Could not complete the request. Please try again.'
const currency = (paise) => formatINR(paise / 100)
const steps = ['Trip & Travellers', 'Personalize', 'Review & Pay']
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

function AddOn({ extra, selection, onChange, travellers, status, maxDays }) {
  return <fieldset className="hybrid-addon" data-booking-field={extra.kind === 'sightseeing' ? 'duration' : extra.kind}>
    <label className="tour-check"><input type="checkbox" checked={!!selection} disabled={!!status?.reason && !selection} onChange={(e) => onChange(e.target.checked
      ? { id: extra.id, rooms: Math.ceil(travellers / (extra.capacity || 1)), nights: 1, days: 1, transfers: 1 } : null)} />
      <span><strong>{extra.label}</strong><small>{currency(extra.amountPaise)} per {unitLabel[extra.unit] || extra.unit}
        {extra.capacity ? ' · Sleeps ' + extra.capacity : ''}</small>{status?.reason && <small>{status.reason}</small>}</span>
    </label>
    {selection && <div className="tour-form-grid">
      {(extra.kind === 'hotel' ? [['rooms', 'Rooms'], ['nights', 'Nights']] : extra.kind === 'sightseeing' ? [['days', 'Additional days']] : []).map(([key, label]) =>
        <label key={key}>{label}<input type="number" min={key === 'rooms' ? Math.ceil(travellers / extra.capacity) : 1} max={key === 'rooms' ? travellers : maxDays} required value={selection[key]} onChange={(event) => onChange({ ...selection, [key]: event.target.value === '' ? '' : Number(event.target.value) })} /></label>)}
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
        <div className="hybrid-total"><dt>{price?.checkout?.available ? 'Checkout total' : 'Estimated total'}</dt><dd><strong>{currency(total)}</strong></dd></div>
      </dl>
      {!price?.checkout?.available && <p className="hybrid-summary-note">Final pricing and availability are checked before payment.</p>}
      <p className="hybrid-summary-note">Pay only when your selected dates and services can be reserved.</p>
    </div>
  </aside>
}

function StandardWizard({ item, photo, user, token }) {
  const { openPayment } = useBooking()
  const [pay, setPay] = useState('full')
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
  const form = useRef(null)
  const returnToReview = useRef(false)
  const setup = item.standard
  const travellers = Number(fields.adults) + Number(fields.children)
  const airportPickup = /^Gaya (?:International )?Airport$/i.test(fields.pickup.split(' · ')[0].trim())
  const airportDrop = /^Gaya (?:International )?Airport$/i.test(fields.drop.split(' · ')[0].trim())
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
  const payload = () => ({ ...fields, airportPickup, airportDrop, services: selected.map(({ extra, ...entry }) => extra.kind === 'hotel'
    ? { ...entry, checkIn: entry.checkIn || fields.date, checkOut: offsetDate(entry.checkIn || fields.date, entry.nights) } : entry), packageId: item.id, checkout: true })
  const check = useBookingDraft(finished ? null : { ...payload(), chooseVehicle: step === 0 && !currentVehicle }, token)
  const draft = check.data
  const stepsFor = { date: 0, travellers: 0, contact: 0, pickup: 0, drop: 0, airport: 1, rooms: 1 }
  const issues = (draft?.issues || []).filter((entry) => step >= 1 || (stepsFor[entry.field] ?? 1) === step ||
    (step === 0 && entry.field === 'vehicle' && !draft?.recommendation))
  function chooseVehicle(id) {
    const extra = setup.addons.find((option) => option.id === id)
    if (extra) changeService(extra, { id })
    else if (currentVehicle) changeService(currentVehicle, null)
  }
  function chooseHotel(id) {
    const extra = setup.addons.find((option) => option.id === id)
    if (extra) changeService(extra, { id, rooms: Math.ceil(travellers / extra.capacity), nights: currentHotel?.nights || 1, checkIn: currentHotel?.checkIn || fields.date })
    else if (currentHotel) changeService(currentHotel.extra, null)
  }
  function changeDate(date) {
    check.setMonth(date ? date.slice(0, 7) + '-01' : '')
    if (currentHotel?.checkIn && fields.date && date) {
      const offset = (Date.parse(currentHotel.checkIn) - Date.parse(fields.date)) / 86400000
      changeService(currentHotel.extra, { ...services[currentHotel.id], checkIn: offsetDate(date, Math.max(0, offset)) })
    }
    patch('date', date)
  }
  function replace(field, id) {
    if (field === 'hotel') { chooseHotel(id); return }
    const rate = setup.addons.find((entry) => entry.id === id)
    if (rate) changeService(rate, { id })
  }
  const goTo = (index) => {
    setStep(index)
    requestAnimationFrame(() => heading.current?.focus())
  }
  function fix(field) {
    if (step === 2) returnToReview.current = true
    setStep(stepsFor[field] ?? 1)
    focusBookingField(form, field)
  }
  async function next(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setStale(false)
    if (check.pending || check.error || !draft) { setError('Check the latest availability before continuing.'); return }
    if (issues.length) { setError('Resolve the selections shown above to continue.'); return }
    if (step === 0 && !/^\+?[0-9]{7,15}$/.test(fields.phone.replace(/[\s()-]/g, ''))) {
      setError('Enter a valid contact number.')
      event.currentTarget.elements.namedItem('phone')?.focus()
      return
    }
    if (step === 0 && transfers && !airports.length) {
      setError('Airport transfers are unavailable for this package. Choose a different location or customize your trip.')
      return
    }
    if (step === 0) { goTo(returnToReview.current ? 2 : 1); returnToReview.current = false; return }
    setBusy(true)
    try {
      if (step !== 2 || !price || stale) {
        const result = await estimateTour(payload(), token)
        setPrice(result)
        setPay(result.checkout.advancePaise != null ? 'advance' : 'full')
        returnToReview.current = false
        goTo(2)
      } else {
        stableKey.current ||= crypto.randomUUID()
        const result = await bookStandardTour({ ...payload(), acceptTerms: true, requestKey: stableKey.current, priceKey: price.priceKey, pay }, token)
        setFinished(result.bookingId)
        openPayment(result.bookingId)
      }
    } catch (e) {
      setError(errorText(e))
      setStale(step === 2 && e.response?.status === 409)
      if (e.response?.status === 409) check.refresh()
    }
    finally { setBusy(false) }
  }
  if (finished) return <div className="tour-form">
    <p className="tour-success" role="status">Your selected services are on hold. Submit your transfer reference within 30 minutes of booking.</p>
    <Link className="tour-button" to={bookingURL(finished)}>Track booking {finished}</Link>
  </div>
  return <div className="hybrid-wizard-layout"><form ref={form} className="tour-form hybrid-wizard direct-standard" onSubmit={next}>
    <Progress labels={steps} step={step} />
    <h3 className="hybrid-step-title" ref={heading} tabIndex={-1}>{['Trip and traveller details', 'Personalize your trip', 'Review and pay'][step]}</h3>
    {step === 0 && <div className="tour-form-grid">
      <label>Package<input value={item.title} readOnly /></label>
      <TravelCalendar label="Travel date" date={fields.date} onDate={changeDate} check={check} earliest={setup.earliest} latest={setup.latest} required />
      <div className="tour-form-grid booking-wide" data-booking-field="travellers">
      <TravellerCounter label="Adults" min={1} max={setup.maxPeople - fields.children} value={fields.adults} onChange={(value) => patch('adults', value)} />
      <TravellerCounter label="Children" min={0} max={setup.maxPeople - fields.adults} value={fields.children} onChange={(value) => patch('children', value)} />
      </div>
      <label data-booking-field="contact">Traveller name<input required maxLength={120} autoComplete="name" {...field('name')} /></label>
      <label>Contact mobile<input required name="phone" type="tel" maxLength={28} autoComplete="tel" {...field('phone')} /></label>
      <label data-booking-field="pickup">Pickup location<input required maxLength={180} list="tour-pickup-locations" {...field('pickup')} /></label>
      <label data-booking-field="drop">Drop-off location<input required maxLength={180} list="tour-pickup-locations" {...field('drop')} /></label>
      <datalist id="tour-pickup-locations"><option value="Hotel" /><option value="Gaya Junction" /><option value="Gaya International Airport" /></datalist>
      <p className="planner-note">Choose a local hotel, Gaya Junction or Gaya Airport. For hotel details, enter “Hotel · Hotel name”. Other locations need a custom quote.</p>
      <TravellerCounter label="Standard luggage bags" min={0} max={40} value={fields.luggage} onChange={(value) => patch('luggage', value)} />
      <p>For accessibility or other special arrangements, <Link to="#request-quote">plan a custom trip</Link>.</p>
    </div>}
    {step === 1 && <>
      <div data-booking-field="vehicle"><ChoiceCards title="Vehicle" name="standard-vehicle" value={currentVehicle?.id || 'sedan'} onChange={chooseVehicle} choices={[
        { ...vehicles[0], details: setup.vehicleCapacity + ' travellers' + (setup.luggageCapacity != null ? ' · up to ' + setup.luggageCapacity + ' bags' : ''), rate: 'Included' },
        ...setup.addons.filter((extra) => extra.kind === 'vehicle').map((extra) => ({
          ...vehicles.find((vehicle) => vehicle.id === extra.id), id: extra.id, label: extra.label,
          details: extra.capacity + ' travellers' + (extra.luggageCapacity != null ? ' · up to ' + extra.luggageCapacity + ' bags' : ''),
          rate: 'Upgrade ' + rateText(extra) + ' / ' + extra.unit,
        })),
      ].map((option) => ({ ...option, ...choiceStatus(draft?.vehicles?.find((rate) => rate.id === option.id), (currentVehicle?.id || 'sedan') === option.id) }))} />
      {draft?.recommendation && <p className="planner-note">Lowest-priced available option for your group and luggage: <strong>{draft.recommendation.label}</strong>.</p>}</div>
      {setup.addons.some((extra) => extra.kind === 'hotel') && <div data-booking-field="hotel"><ChoiceCards title="Optional accommodation" name="standard-stay"
        value={currentHotel?.id || 'none'} onChange={chooseHotel} choices={[stays[0], ...setup.addons.filter((extra) => extra.kind === 'hotel').map((extra) => ({
          ...stays.find((stay) => stay.id === extra.id), id: extra.id, label: extra.label,
          details: 'Sleeps ' + extra.capacity + ' per room · ' + Math.ceil(travellers / extra.capacity) + ' room(s) minimum',
          ...choiceStatus(draft?.hotels?.find((rate) => rate.id === extra.id), currentHotel?.id === extra.id),
          rate: 'From ' + rateText(extra) + ' / ' + (unitLabel[extra.unit] || extra.unit),
        }))]} /></div>}
      {currentHotel && <div className="booking-step-fields" data-booking-field="rooms">
        <p>Room images represent the category. The team will confirm the property and available facilities.</p>
        <p className="planner-note">{currentHotel.rooms} room(s) · {currentHotel.nights} night(s) · {currency(currentHotel.extra.amountPaise *
          ({ 'room-night': currentHotel.rooms * currentHotel.nights, room: currentHotel.rooms, night: currentHotel.nights })[currentHotel.extra.unit])}</p>
        <div className="tour-form-grid">
          <TravellerCounter label="Rooms" min={Math.ceil(travellers / currentHotel.extra.capacity)} max={travellers} value={currentHotel.rooms}
            onChange={(rooms) => changeService(currentHotel.extra, { ...services[currentHotel.id], rooms: Math.max(rooms, Math.ceil(travellers / currentHotel.extra.capacity)) })} />
          <label>Check-in<input type="date" min={fields.date} required value={currentHotel.checkIn || fields.date} onChange={(event) =>
            changeService(currentHotel.extra, { ...services[currentHotel.id], checkIn: event.target.value })} /></label>
          <label>Nights<input type="number" min="1" max={item.days.length + Number(selected.find(({ extra }) => extra.kind === 'sightseeing')?.days || 0)} required value={currentHotel.nights}
            onChange={(event) => changeService(currentHotel.extra, { ...services[currentHotel.id], nights: Number(event.target.value) })} /></label>
          <label>Check-out<input type="date" min={offsetDate(currentHotel.checkIn || fields.date, 1)} required value={offsetDate(currentHotel.checkIn || fields.date, currentHotel.nights)}
            onChange={(event) => changeService(currentHotel.extra, { ...services[currentHotel.id],
              nights: (Date.parse(event.target.value) - Date.parse(currentHotel.checkIn || fields.date)) / 86400000 || 0 })} /></label>
        </div>
      </div>}
      {transfers > 0 && <div data-booking-field="airport">{airports.length > 1 ? <label>Airport transfer service<select required value={activeAirport} onChange={(event) => {
        setPrice(null)
        setServices((current) => ({ ...current, airport: { id: event.target.value } }))
      }}><option value="">Choose a transfer service</option>{airports.map((extra) => <option key={extra.id} value={extra.id}>{extra.label} · {currency(extra.amountPaise)} per transfer</option>)}</select></label>
        : <p>{airports[0]?.label} · {transfers} {transfers === 1 ? 'transfer' : 'transfers'} for your selected locations</p>}</div>}
      {transfers > 0 && currentVehicle && <p className="planner-note">Upgraded airport transfers need a <Link to="#request-quote">custom quote</Link>. Choose the sedan for an automatically priced Gaya Airport transfer.</p>}
      {!setup.addons.some((extra) => !['vehicle', 'airport'].includes(extra.kind)) && <p>Use Customize Your Trip to request other arrangements.</p>}
      <div className="booking-step-fields" data-booking-field="services">{setup.addons.filter((extra) => !['vehicle', 'airport', 'hotel'].includes(extra.kind)).map((extra) => <AddOn key={extra.id} extra={extra} selection={services[extra.id]}
        travellers={travellers} status={draft?.services?.find((rate) => rate.id === extra.id)} maxDays={14 - item.days.length}
        onChange={(value) => changeService(extra, value)} />)}</div>
      {selected.some(({ extra }) => extra.kind === 'meal') && <label>Dietary preferences<input maxLength={250} {...field('dietary')} placeholder="Vegetarian by default · add any dietary needs here" /></label>}
      <Link className="tour-arrow" to="/licenses#trip-planner">Vehicle and room photo credits</Link>
    </>}
    {step === 2 && price && <>
      <h3>{item.title} · {formatDate(fields.date)}</h3>
      <p>{fields.name} · {travellers} {travellers === 1 ? 'traveller' : 'travellers'} · {fields.phone}</p>
      <p>Pickup {fields.pickup} · Drop-off {fields.drop}</p>
      <div className="direct-mobile-price"><TourPrice price={price} showTerms={false} /></div>
      <CheckoutChoices price={price} pay={pay} setPay={setPay} name="standard-payment" />
    </>}
    <BookingIssues issues={issues} date={fields.date} suggestions={draft?.suggestions} go={fix} review={step === 2}
      actions={{ date: changeDate, vehicle: chooseVehicle, replace, rooms: currentHotel ? (rooms) =>
        changeService(currentHotel.extra, { ...services[currentHotel.id], rooms }) : undefined }} />
    {issues.some((entry) => entry.quote) && <Link to="#request-quote">Request a quote for a special arrangement</Link>}
    {check.error && step !== 0 && <p role="alert">Availability could not be checked. <button type="button" onClick={check.refresh}>Retry</button></p>}
    {error && !issues.length && <p className="tour-error" role="alert">{error}</p>}
    <div className="tour-actions hybrid-wizard-actions">
      {step > 0 && <button className="tour-button tour-button-outline" type="button" disabled={busy} onClick={() => { setError(''); setStale(false); goTo(step - 1) }}>Back</button>}
      {(step !== 2 || !issues.length) && <button className="tour-button" type="submit" disabled={busy || check.pending}>{busy || check.pending ? 'Checking…' : step === 2 ? (price?.checkout.available && !stale ? 'Continue to payment' : 'Check price and availability') : step === 1 || returnToReview.current ? 'Review price and availability' : 'Continue'}</button>}
    </div>
  </form><BookingSummary item={item} photo={photo} fields={fields} selected={selected} price={price?.checkout.available ? price : draft?.estimate} /></div>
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
