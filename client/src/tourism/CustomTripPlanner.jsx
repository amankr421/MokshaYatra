import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { formatDate, formatINR } from '../utils/adminHelpers'
import { bookStandardTour, estimateTour, getCheckoutOptions, requestQuote } from './api'
import { useBooking } from '../context/BookingContext'
import CheckoutChoices from './CheckoutChoices'
import { TourPrice } from './TourPrice'
import { packagePath } from './catalog'
import { ChoiceCards, Progress, TravellerCounter, indiaDay, rateText, stays, vehicles } from './PlannerControls'
import { BookingIssues, TravelCalendar, choiceStatus, focusBookingField, useBookingDraft } from './BookingValidation'

const labels = ['Destinations', 'Travellers', 'Comfort', 'Preferences', 'Review']
const areaOptions = [
  { id: 'Gaya Ji', image: 'vishnupad-temple', description: 'Temples, ghats and sacred hills' },
  { id: 'Bodh Gaya', image: 'mahabodhi-temple', description: 'Buddhist pilgrimage and monasteries' },
  { id: 'Both cities', image: 'great-buddha-statue', description: 'Explore Gaya and Bodh Gaya together' },
]
const hubs = ['Hotel', 'Gaya Junction', 'Gaya International Airport', 'Other address']
const packagesByArea = { 'Gaya Ji': 'gaya-ji-darshan', 'Bodh Gaya': 'bodh-gaya-explorer', 'Both cities': 'gaya-bodh-gaya-complete-tour' }
const mealChoices = [['meal-breakfast', 'Breakfast'], ['meal-lunch', 'Lunch'], ['meal-dinner', 'Dinner'], ['meal-full', 'Full meal plan']]
const groupTypes = ['Family', 'Couple', 'Solo', 'Pilgrimage', 'Group']
const budgets = ['Flexible', 'Under ₹5,000', '₹5,000–₹10,000', '₹10,000–₹20,000', 'Above ₹20,000']

function Location({ field, title, value, detail, change, changeDetail }) {
  return <div className="planner-location" data-booking-field={field}><label>{title}<select value={value} onChange={(event) => change(event.target.value)}>
    {hubs.map((hub) => <option key={hub}>{hub}</option>)}
  </select></label>
    <label>{({ Hotel: 'Hotel name or address (if known)', 'Gaya Junction': 'Train number or time (optional)',
      'Gaya International Airport': 'Flight number or time (optional)', 'Other address': 'Address or landmark' })[value]}
      <input required={value === 'Other address'} maxLength={135} value={detail} onChange={(event) => changeDetail(event.target.value)} />
    </label>
  </div>
}

function Planner({ item, destinations, standard, user, token, profiles }) {
  const { openPayment } = useBooking()
  const defaultArea = Object.keys(packagesByArea).find((area) => packagesByArea[area] === item.id) || 'Both cities'
  const [step, setStep] = useState(0)
  const [search, setSearch] = useState('')
  const [state, setState] = useState({
    area: defaultArea, duration: parseInt(item.duration) || 2, durationFlexible: false, destinations: [], date: '', dateFlexible: false,
    adults: 2, children: 0, group: 'Family', elderly: false, accessibility: '', luggage: 1, vehicle: profiles[defaultArea]?.vehicleId || 'sedan', hotel: 'none',
    rooms: 1, nights: 1, pickup: 'Hotel', pickupDetail: '', drop: 'Gaya Junction', dropDetail: '', guide: 'Not required', extras: [],
    language: '', meals: [], dietary: '', budget: 'Flexible', pace: 'Balanced', special: '', name: [user.firstName, user.lastName].join(' '), phone: user.phone || '',
  })
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [price, setPrice] = useState(null)
  const [reason, setReason] = useState('')
  const [quoteMode, setQuoteMode] = useState(false)
  const [pay, setPay] = useState('full')
  const [booked, setBooked] = useState('')
  const requestKey = useRef(null)
  const title = useRef(null)
  const form = useRef(null)
  const returnToReview = useRef(false)
  const patch = (key, value) => { setPrice(null); setReason(''); setState((current) => ({ ...current, [key]: value })) }
  const input = (key) => ({ value: state[key], onChange: (event) => patch(key, event.target.value) })
  const checkbox = (key) => ({ checked: state[key], onChange: (event) => patch(key, event.target.checked) })
  const profile = profiles[state.area]
  const recommended = standard.packages?.find((pack) => pack.id === (profile?.packageId || packagesByArea[state.area]))
  const rates = new Map(recommended?.standard.addons.map((extra) => [extra.id, extra]) || [])
  const people = state.adults + state.children
  const findPlace = (id) => destinations.find((place) => place.id === id)
  const matchedPlaces = destinations.filter((place) =>
    (state.area === 'Both cities' || place.area === state.area) && place.title.toLowerCase().includes(search.trim().toLowerCase()))
  const chosenPlaces = state.destinations.map(findPlace).filter(Boolean)
  const hotel = stays.find((stay) => stay.id === state.hotel)
  const vehicle = vehicles.find((option) => option.id === state.vehicle)
  const configuredVehicle = rates.get(state.vehicle)
  const capacity = state.vehicle === 'sedan' ? recommended?.standard.vehicleCapacity || 4 : configuredVehicle?.capacity
  const luggage = state.vehicle === 'sedan' ? recommended?.standard.luggageCapacity : configuredVehicle?.luggageCapacity
  const manualVehicle = !capacity || people > capacity || (luggage != null && state.luggage > luggage)
  const selectedMeals = mealChoices.filter(([id]) => state.meals.includes(id))
  const hotelExtra = rates.get(state.hotel)
  const days = Number(state.duration)
  const additionalDays = Math.max(0, days - (profile?.baseDays || 1))
  const location = (type, detail) => detail.trim() ? type + ' · ' + detail.trim() : type
  const phone = state.phone.replace(/[\s()-]/g, '')
  const guideId = { Hindi: 'guide-hindi', English: 'guide-english' }[state.guide]
  const airportPickup = state.pickup === 'Gaya International Airport', airportDrop = state.drop === 'Gaya International Airport'
  const transfers = Number(airportPickup) + Number(airportDrop)
  const serviceFields = [
    ...(state.vehicle === 'sedan' || state.vehicle === profile?.vehicleId ? [] : [{ id: state.vehicle }]),
    ...(state.hotel === 'none' ? [] : [{ id: state.hotel, rooms: state.rooms, nights: state.nights }]),
    ...(guideId ? [{ id: guideId }] : []), ...state.meals.map((id) => ({ id })),
    ...state.extras.map((id) => ({ id })), ...(transfers ? [{ id: 'gaya-airport-sedan', transfers }] : []),
  ]
  const estimatedLines = profile?.enabled ? [
    [`Base sightseeing · ${state.area}`, profile.basePaise],
    ...(additionalDays && profile.additionalDayPaise ? [['Additional sightseeing days × ' + additionalDays, profile.additionalDayPaise * additionalDays]] : []),
    ...(profile.includedAddons || []).map((id) => [rates.get(id)?.label + ' (included)', 0]),
    ...serviceFields.flatMap(({ id, rooms = 1, nights = Number(state.duration), transfers = 1 }) => {
      const extra = rates.get(id)
      if (!extra || profile.includedAddons?.includes(id)) return []
      const quantity = { trip: 1, day: days, person: people, 'person-day': people * days, room: rooms, night: nights, 'room-night': rooms * nights, transfer: transfers }[extra.unit]
      return [[extra.label + ' × ' + quantity, extra.amountPaise * quantity]]
    }),
  ] : []
  const estimatedTotal = estimatedLines.reduce((sum, [, value]) => sum + value, 0)
  const budgetLimit = { 'Under ₹5,000': 500000, '₹5,000–₹10,000': 1000000, '₹10,000–₹20,000': 2000000 }[state.budget]
  const checkoutFields = () => ({ checkout: true, name: state.name.trim(), phone, date: state.date, adults: state.adults, children: state.children,
    luggage: state.luggage, pickup: location(state.pickup, state.pickupDetail), drop: location(state.drop, state.dropDetail),
    airportPickup, airportDrop, dietary: state.dietary, services: serviceFields,
    custom: { area: state.area, duration: Number(state.duration), stops: state.destinations, vehicle: state.vehicle,
      flexible: state.durationFlexible || state.dateFlexible, special: state.special || state.accessibility || (state.guide === 'Other language' ? 'Custom guide language' : '') },
  })
  const check = useBookingDraft(booked || result ? null : { ...checkoutFields(), chooseVehicle: step < 2 && state.vehicle === 'sedan' }, token)
  const draft = check.data
  const stepsFor = { route: 0, duration: 0, date: 1, travellers: 1, vehicle: 2, hotel: 2, rooms: 2, pickup: 2, drop: 2, airport: 2,
    services: 3, guide: 3, meal: 3, other: 3, preferences: 3, contact: 4 }
  const issues = (draft?.issues || []).filter((entry) => step === 4 || (stepsFor[entry.field] ?? 3) === step ||
    (step === 1 && entry.dates?.length))
  const lodging = draft?.hotels || []
  const options = draft?.services || []
  const lines = draft?.estimate?.items.map(({ label, quantity, amountPaise }) => [label + (quantity > 1 ? ' × ' + quantity : ''), amountPaise]) || estimatedLines
  const liveTotal = draft?.estimate?.totalPaise ?? estimatedTotal
  function changeDate(date) {
    check.setMonth(date ? date.slice(0, 7) + '-01' : '')
    patch('date', date)
  }
  function selectHotel(id) {
    setPrice(null); setReason('')
    setState((current) => ({ ...current, hotel: id, rooms: Math.ceil(people / (rates.get(id)?.capacity || people)) }))
  }
  function replace(field, id) {
    if (field === 'hotel') selectHotel(id)
    if (field === 'guide') patch('guide', id === 'guide-hindi' ? 'Hindi' : 'English')
  }
  function fix(field) {
    if (step === 4) returnToReview.current = true
    setStep(stepsFor[field] ?? 3)
    focusBookingField(form, field)
  }

  async function verifyPrice() {
    if (!/^\+?[0-9]{7,15}$/.test(phone) || !state.name.trim()) { setError('Enter your name and a valid mobile number.'); return }
    setBusy(true)
    setError('')
    try {
      const quote = await estimateTour(checkoutFields(), token)
      setPrice(quote)
      setReason(quote.checkout.reason)
      setPay(quote.checkout.advancePaise == null ? 'full' : 'advance')
    } catch (e) {
      if ([400, 409].includes(e.response?.status)) { setReason(e.response.data.message); check.refresh() }
      else setError(e.response?.data?.message || 'Could not check pricing and availability. Try again.')
    } finally { setBusy(false) }
  }

  function go(index) {
    setStep(index)
    setError('')
    requestAnimationFrame(() => title.current?.focus())
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    if (!quoteMode && (check.pending || check.error || !draft || issues.length)) {
      setError('Check the selections above before continuing.')
      return
    }
    if (step < labels.length - 1) {
      if (returnToReview.current) { returnToReview.current = false; return go(4) }
      return go(step + 1)
    }
    if (!quoteMode && !price?.checkout.available) return verifyPrice()
    const guide = state.guide === 'Not required' ? 'Not required' : 'Requested'
    if (!/^\+?[0-9]{7,15}$/.test(phone)) { setError('Enter a valid mobile number.'); return }
    setBusy(true)
    setError('')
    requestKey.current ||= crypto.randomUUID()
    try {
      if (!quoteMode && price?.checkout.available) {
        const booking = await bookStandardTour({ ...checkoutFields(), acceptTerms: true, requestKey: requestKey.current, priceKey: price.priceKey, pay }, token)
        setBooked(booking.bookingId)
        openPayment(booking.bookingId)
        return
      }
      setResult(await requestQuote({
        requestKey: requestKey.current, packageId: recommended?.id || item.id, name: state.name.trim(), phone,
        adults: state.adults, children: state.children, date: state.date || indiaDay(), duration: Number(state.duration),
        pickup: location(state.pickup, state.pickupDetail), drop: location(state.drop, state.dropDetail),
        transport: { sedan: 'Sedan', 'vehicle-mpv': 'MPV', 'vehicle-suv': 'SUV', tempo: 'Larger group vehicle' }[state.vehicle],
        accommodation: { none: 'No hotel required', 'hotel-budget': 'Budget', 'hotel-standard': 'Standard', 'hotel-premium': 'Premium' }[state.hotel],
        guide, language: state.guide === 'Other language' ? state.language : guide === 'Requested' ? state.guide : '',
        meals: state.meals.length > 0, budget: state.budget,
        special: [state.special, state.extras.length && 'Additional services: ' + state.extras.map((id) => rates.get(id)?.label || id).join(', ')].filter(Boolean).join('\n').slice(0, 1800), destinations: state.destinations,
        planner: { area: state.area, durationFlexible: state.durationFlexible, dateFlexible: state.dateFlexible,
          group: state.group, elderly: state.elderly, accessibility: state.accessibility, luggage: state.luggage,
          ...(state.hotel !== 'none' && { rooms: state.rooms, nights: state.nights }),
          meals: state.meals, dietary: state.meals.length ? state.dietary || 'Vegetarian' : '', pace: state.pace },
      }, token))
    } catch (e) {
      if (price?.checkout.available && e.response?.status === 409) { setPrice(null); check.refresh() }
      setError(e.response?.data?.message || 'Could not submit your trip. Please try again.')
    }
    finally { setBusy(false) }
  }

  if (booked) return <div className="tour-form"><p role="status">Your selected services are on hold for payment.</p><Link to={'/dashboard/bookings/' + booked}>Open your booking</Link></div>
  if (result) return <div className="tour-form"><p className="tour-success" role="status">Enquiry received. Reference <strong>{result.reference}</strong>.</p>
    <Link className="tour-button" to="/dashboard#my-tours">View my tourism enquiries</Link></div>
  return <form ref={form} className="tour-form hybrid-wizard planner" onSubmit={submit}>
    <Progress labels={labels} step={step} />
    {!!lines.length && !price?.checkout.available && <details className="direct-terms" open={step === 4}>
      <summary>{draft?.estimate ? 'Estimated total' : 'Subtotal for priced choices'} · <strong>{formatINR(liveTotal / 100)}</strong></summary>
      <dl className="tour-facts">{lines.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{formatINR(value / 100)}</dd></div>)}</dl>
      <p>Availability and the checkout total are checked before payment.</p>
    </details>}
    <h3 className="hybrid-step-title" ref={title} tabIndex={-1}>{['Where would you like to go?', 'Who’s travelling?', 'Choose how you travel and stay', 'Make the trip your own', 'Review your journey'][step]}</h3>
    {step === 0 && <div className="booking-step-fields" data-booking-field="route">
      <ChoiceCards title="Choose an area" name="planner-area" choices={areaOptions.map((option) => ({
        ...option, label: option.id, image: undefined, photo: findPlace(option.image)?.photos[0],
      }))} value={state.area} onChange={(area) => {
        setPrice(null); setReason('')
        setState((current) => ({ ...current, area, destinations: [], extras: [], vehicle: profiles[area]?.vehicleId || 'sedan', duration: area === 'Both cities' ? 2 : 1 }))
      }} />
      {recommended && <div className="planner-suggestion"><span>Popular itinerary<br /><strong>{recommended.title}</strong></span>
        <button type="button" className="tour-button tour-button-outline" onClick={() => patch('destinations',
          [...new Set(recommended.days.flatMap((day) => day.stops))].filter((id) => findPlace(id) && (!profile?.enabled || profile.allowedStops.includes(id))))}>Use these stops</button>
      </div>}
      <label>Search for individual stops<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search temples, monasteries and more" /></label>
      <div className="planner-chips" role="group" aria-label="Individual stops">{matchedPlaces.map((place) => {
        const pressed = state.destinations.includes(place.id)
        return <button key={place.id} type="button" aria-pressed={pressed} onClick={() => patch('destinations',
          pressed ? state.destinations.filter((id) => id !== place.id) : [...state.destinations, place.id])}>{pressed ? '✓ ' : ''}{place.title}
          {(!profile?.enabled || !profile.allowedStops.includes(place.id)) && <small> · Quote only</small>}</button>
      })}{!matchedPlaces.length && <p>No matching destinations.</p>}</div>
      <div className="tour-form-grid">
        <label data-booking-field="duration">Preferred duration<select {...input('duration')}>{Array.from({ length: 14 }, (_, index) => index + 1).map((option) => <option key={option} value={option}>{option} {option === 1 ? 'day' : 'days'}{option > (profile?.maxDuration || 7) ? ' · quote' : ''}</option>)}</select></label>
        <label className="tour-check"><input type="checkbox" {...checkbox('durationFlexible')} />Duration is flexible</label>
      </div>
    </div>}
    {step === 1 && <>
      <div data-booking-field="travellers"><TravellerCounter label="Adults" value={state.adults} min={1} max={40} onChange={(value) => patch('adults', value)} /></div>
      <TravellerCounter label="Children" value={state.children} min={0} max={30} onChange={(value) => patch('children', value)} />
      <div className="tour-form-grid">
        <TravelCalendar label="Preferred travel date" date={state.date} onDate={changeDate} check={check}
          earliest={recommended?.standard.earliest || indiaDay()} latest={recommended?.standard.latest} required disabled={state.dateFlexible} />
        <label>Type of trip<select {...input('group')}>{groupTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
        <label className="tour-check"><input type="checkbox" {...checkbox('dateFlexible')} />My dates are flexible</label>
        <label className="tour-check"><input type="checkbox" {...checkbox('elderly')} />Travelling with senior guests</label>
      </div>
      <label>Accessibility needs<textarea rows={2} maxLength={500} {...input('accessibility')} placeholder="Optional. For example, step-free access or wheelchair assistance." /></label>
    </>}
    {step === 2 && <>
      <div data-booking-field="vehicle"><ChoiceCards title="Vehicle preference" name="planner-vehicle" value={state.vehicle} onChange={(id) => patch('vehicle', id)}
        choices={vehicles.map((option) => {
          const extra = rates.get(option.id)
          const seats = option.id === 'sedan' ? recommended?.standard.vehicleCapacity || 4 : extra?.capacity
          const bags = option.id === 'sedan' ? recommended?.standard.luggageCapacity : extra?.luggageCapacity
          return { ...option, ...choiceStatus(draft?.vehicles?.find((rate) => rate.id === option.id), state.vehicle === option.id || quoteMode),
            details: seats ? seats + ' travellers' + (bags != null ? ' · up to ' + bags + ' standard bags' : '') : '',
            rate: profile?.enabled && (profile.vehicleId || 'sedan') === option.id ? 'Included in base rate'
              : extra ? 'Indicative upgrade ' + rateText(extra) + ' / day' : option.id === 'sedan' ? 'Standard vehicle' : 'Custom quote' }
        })} />
      <TravellerCounter label="Standard luggage bags" value={state.luggage} min={0} max={40} onChange={(value) => patch('luggage', value)} />
      {draft?.recommendation && <p className="planner-note">Lowest-priced available option: <strong>{draft.recommendation.label}</strong>.</p>}</div>
      <div data-booking-field="hotel"><ChoiceCards title="Accommodation preference" name="planner-hotel" value={state.hotel} onChange={selectHotel}
        choices={stays.map((stay) => {
          const rate = rates.get(stay.id)
          return { ...stay, ...choiceStatus(lodging.find((choice) => choice.id === stay.id), state.hotel === stay.id || quoteMode),
            ...(rate && { rate: rateText(rate) + ' / ' + ({ 'room-night': 'room / night' }[rate.unit] || rate.unit),
              details: 'Sleeps ' + rate.capacity + ' per room · ' + Math.ceil(people / rate.capacity) + ' room(s) minimum' }) }
        })} /></div>
      {state.hotel !== 'none' && <>
        <p className="planner-note">Room photos illustrate the category. {hotelExtra && <>
          {state.rooms} room(s) · {state.nights} night(s) · {formatINR(hotelExtra.amountPaise *
            ({ 'room-night': state.rooms * state.nights, room: state.rooms, night: state.nights })[hotelExtra.unit] / 100)}.
        </>}</p>
        <div className="tour-form-grid" data-booking-field="rooms">
          <TravellerCounter label="Rooms" value={state.rooms} min={Math.ceil(people / (hotelExtra?.capacity || people))} max={people}
            onChange={(value) => patch('rooms', Math.max(value, Math.ceil(people / (hotelExtra?.capacity || people))))} />
          <TravellerCounter label="Nights" value={state.nights} min={1} max={days} onChange={(value) => patch('nights', value)} />
        </div>
      </>}
      <div className="tour-form-grid" data-booking-field="airport">
        <Location field="pickup" title="Pickup" value={state.pickup} detail={state.pickupDetail} change={(value) => { patch('pickup', value); patch('pickupDetail', '') }} changeDetail={(value) => patch('pickupDetail', value)} />
        <Location field="drop" title="Drop-off" value={state.drop} detail={state.dropDetail} change={(value) => { patch('drop', value); patch('dropDetail', '') }} changeDetail={(value) => patch('dropDetail', value)} />
      </div>
      <Link className="tour-arrow" to="/licenses#trip-planner">Vehicle and room photo credits</Link>
    </>}
    {step === 3 && <>
      <div className="tour-form-grid">
        <label data-booking-field="guide">Guide preference<select {...input('guide')}>{['Not required', 'Hindi', 'English', 'Other language'].map((option) => {
          const id = { Hindi: 'guide-hindi', English: 'guide-english' }[option]
          const availability = options.find((entry) => entry.id === id)
          return <option key={option} disabled={!!availability?.reason && state.guide !== option && !quoteMode} value={option}>
            {option}{rates.has(id) ? ' · ' + rateText(rates.get(id)) + ' / day' : id ? ' · quote' : ''}{availability?.reason ? ' · unavailable' : ''}
          </option>
        })}</select></label>
        {state.guide === 'Other language' && <label>Preferred language<input required maxLength={100} {...input('language')} /></label>}
        <label>Estimated budget<select {...input('budget')}>{budgets.map((option) => <option key={option}>{option}</option>)}</select></label>
        <label>Travel pace<select {...input('pace')}>{['Relaxed', 'Balanced', 'Maximum sightseeing'].map((option) => <option key={option}>{option}</option>)}</select></label>
      </div>
      <fieldset className="planner-fieldset" data-booking-field="meal"><legend>Meals to arrange</legend><div className="planner-chips">
        {mealChoices.map(([id, label]) => <button key={id} type="button" aria-pressed={state.meals.includes(id)}
          disabled={!quoteMode && !state.meals.includes(id) && !!options.find((entry) => entry.id === id)?.reason}
          onClick={() => patch('meals', state.meals.includes(id) ? state.meals.filter((meal) => meal !== id)
            : id === 'meal-full' ? [id] : [...state.meals.filter((meal) => meal !== 'meal-full'), id])}>
          {label} · {rates.has(id) ? rateText(rates.get(id)) + ' / person / day' : 'Quote'}
          {options.find((entry) => entry.id === id)?.reason && ' · Unavailable'}</button>)}
      </div></fieldset>
      {!!state.meals.length && <label>Dietary preferences<input maxLength={250} {...input('dietary')} placeholder="Vegetarian by default" /></label>}
      <div className="booking-step-fields" data-booking-field="services">{recommended?.standard.addons.filter((extra) => extra.kind === 'other').map((extra) => <label className="tour-check" data-booking-field="other" key={extra.id}>
        <input type="checkbox" checked={state.extras.includes(extra.id)} disabled={!quoteMode && !state.extras.includes(extra.id) && !!options.find((entry) => entry.id === extra.id)?.reason} onChange={(event) => patch('extras', event.target.checked ? [...state.extras, extra.id] : state.extras.filter((id) => id !== extra.id))} />
        {extra.label} · {rateText(extra)} / {extra.unit}
        {options.find((entry) => entry.id === extra.id)?.reason && ' · Unavailable'}
      </label>)}</div>
      <label data-booking-field="preferences">Special requests<textarea rows={3} maxLength={1800} {...input('special')} placeholder="Anything else the team should know?" /></label>
    </>}
    {step === 4 && <>
      <details open={!price?.checkout.available} className="direct-terms"><summary>Trip and traveller details</summary>
      <dl className="tour-facts planner-review">{[
        ['Destination', state.area], ['Selected stops', chosenPlaces.map((place) => place.title).join(', ') || 'Suggest a route'],
        ['Dates', (state.date ? formatDate(state.date) : 'To be arranged') + (state.dateFlexible ? ' · Flexible' : '')],
        ['Duration', state.duration + (Number(state.duration) === 1 ? ' day' : ' days') + (state.durationFlexible ? ' · Flexible' : '')],
        ['Travellers', state.adults + ' adults, ' + state.children + ' children · ' + state.group],
        ['Vehicle', vehicle.label + (manualVehicle ? ' · Confirm with team' : '')],
        ['Hotel', hotel.label + (state.hotel === 'none' ? '' : ' · ' + state.rooms + ' room(s), ' + state.nights + ' night(s)')],
        ['Pickup and drop', locationSummary(state)], ['Guide', state.guide === 'Other language' ? state.language : state.guide],
        ['Meals', selectedMeals.map(([, name]) => name).join(', ') || 'Not requested'],
        ['Pace and budget', state.pace + ' · ' + state.budget],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></details>
      {reason && !issues.length && <p className="planner-note" role="status">{reason}</p>}
      {!quoteMode && price?.checkout.available && <><TourPrice price={price} showTerms={false} />
        <details className="direct-terms"><summary>Day-by-day itinerary</summary>
          <ol className="tour-itinerary">{price.itinerary.map((day, index) => <li key={index}><strong>{day.title}</strong><p>{day.text}</p></li>)}</ol>
        </details></>}
      <div className="tour-form-grid">
        <label data-booking-field="contact">Contact name<input required maxLength={120} autoComplete="name" {...input('name')} /></label>
        <label>Account email<input type="email" value={user.email} readOnly /></label>
        <label>Contact mobile<input required type="tel" maxLength={28} autoComplete="tel" {...input('phone')} /></label>
      </div>
      {!quoteMode && price?.checkout.available && <CheckoutChoices price={price} pay={pay} setPay={setPay} name="custom-payment" />}
      {quoteMode && <label className="tour-check"><input type="checkbox" required /><span>I’ve read the <Link to="/booking-policy" target="_blank" rel="noreferrer">booking and cancellation policy</Link>.</span></label>}
    </>}
    <BookingIssues issues={issues} date={state.date} suggestions={draft?.suggestions} go={fix} review={step === 4}
      actions={{ date: changeDate, rooms: (rooms) => patch('rooms', rooms), vehicle: (id) => patch('vehicle', id), replace,
        removeStop: (id) => patch('destinations', state.destinations.filter((stop) => stop !== id)) }} />
    {check.error && step !== 1 && <p role="alert">Availability could not be checked. <button type="button" onClick={check.refresh}>Retry</button></p>}
    {quoteMode ? <p className="planner-note">You’re preparing a personalized quote. <button type="button" className="booking-issue-link" onClick={() => setQuoteMode(false)}>Switch to online booking</button></p>
      : draft?.issues.some((entry) => entry.quote) && <button type="button" className="tour-button tour-button-outline" onClick={() => { setQuoteMode(true); setPrice(null); setError('') }}>Continue with a personalized quote</button>}
    {budgetLimit && estimatedTotal > budgetLimit && <p className="planner-note">The priced choices exceed your budget. Try a different vehicle, room category or fewer add-ons.</p>}
    {error && !issues.length && <p className="tour-error" role="alert">{error}</p>}
    <div className="tour-actions hybrid-wizard-actions">
      {step > 0 && <button type="button" className="tour-button tour-button-outline" onClick={() => go(step - 1)} disabled={busy}>Back</button>}
      <button type="submit" className="tour-button" disabled={busy || (check.pending && !quoteMode)}>
        {busy || (check.pending && !quoteMode) ? 'Checking…' : step < 4 ? 'Continue' : quoteMode ? 'Request My Personalized Quote'
          : price?.checkout.available ? 'Continue to payment' : 'Check price and availability'}</button>
    </div>
  </form>
}

function locationSummary({ pickup, drop, pickupDetail, dropDetail }) {
  return [pickup, pickupDetail, '→', drop, dropDetail].filter(Boolean).join(' ')
}

export default function CustomTripPlanner({ item, destinations, standard }) {
  const { currentUser, getToken, loading } = useAuth()
  const [profiles, setProfiles] = useState({})
  useEffect(() => {
    const controller = new AbortController()
    getCheckoutOptions(controller.signal).then((data) => setProfiles(data.custom || {})).catch(() => {})
    return () => controller.abort()
  }, [])
  return <section className="hybrid-request-panel"><h2>Plan Your Journey</h2>
    {loading ? <p role="status">Checking your account…</p> : !currentUser
      ? <div className="tour-form"><p>Sign in to save your plan and receive a personalized quote.</p>
        <Link className="tour-button" to="/login" state={{ returnTo: packagePath(item.id) + '#request-quote' }}>Sign in to plan your trip</Link></div>
      : <Planner key={currentUser.email} item={item} destinations={destinations} standard={standard} user={currentUser} token={getToken()} profiles={profiles} />}
  </section>
}
