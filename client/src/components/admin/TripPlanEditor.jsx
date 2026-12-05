import React, { useId, useState } from 'react'
import {
  cabOptions, dayPlanOptions, hotelOptions, findHotel, PICKUP_OPTIONS,
  PLACES_TO_VISIT, RITUAL_POINTS, TRAVEL_NOTES, TRANSPORT_GUIDE,
} from '../../utils/travelGuide'

const timeOptions = (date, hours, nextDay = false) => {
  const start = new Date(date)
  if (!date || Number.isNaN(start.getTime())) return []
  if (nextDay) start.setUTCDate(start.getUTCDate() + 1)
  const day = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
  }).format(start)
  return hours.map((hour) => day + ', ' + hour + ' IST')
}

function Presets({ label, options, onPick }) {
  return <label className="admin-trip-preset">
    {label}
    <select value="" onChange={(event) => {
      if (event.target.value) onPick(options[Number(event.target.value) - 1])
    }}>
      <option value="">Choose a preset</option>
      {options.map((option, index) => <option key={index} value={index + 1}>{option.name || option}</option>)}
    </select>
  </label>
}

function TripField({ label, name, value, onChange, length, multiline, type = 'text' }) {
  const labelId = useId()
  const props = { 'aria-labelledby': labelId, name, value: value || '', onChange: (event) => onChange(event.target.value), maxLength: length }
  return <label><span id={labelId}>{label}</span>{multiline ? <textarea {...props} rows={3} /> : <input {...props} type={type} />}</label>
}

export default function TripPlanEditor({ booking, busy, onSave }) {
  const [changes, setChanges] = useState({})
  const [saved, setSaved] = useState(false)
  const nextStopId = useId()
  const packageType = booking.package.type
  const draft = { ...booking.trip, ...changes }
  const days = dayPlanOptions(packageType)
  const options = hotelOptions(packageType)
  const chosenHotel = findHotel(draft.hotelName)
  const stops = draft.sightseeing || []

  function update(values) {
    setChanges((previous) => ({ ...previous, ...values }))
    setSaved(false)
  }

  function field(name, label, length, extra = {}) {
    return <TripField name={name} label={label} length={length} value={draft[name]}
      onChange={(value) => update({ [name]: value })} {...extra} />
  }

  function preset(name, label, values) {
    return <Presets label={label} options={values} onPick={(value) => update({ [name]: value })} />
  }

  function addStop(name = '') {
    if (stops.length === 4) return
    update({ sightseeing: [...stops, { name, note: '', photoUrl: '' }] })
  }

  function editStop(index, fieldName, value) {
    update({ sightseeing: stops.map((stop, position) => position === index ? { ...stop, [fieldName]: value } : stop) })
  }

  return (
    <details className="admin-transfer-list">
      <summary>Traveller itinerary and logistics</summary>
      <p>{packageType} package · {booking.peopleCount} traveller(s). Start with a preset or enter your own details. Save once arrangements are ready to share in My Bookings.</p>
      <form className="admin-trip-fields" onSubmit={async (event) => {
        event.preventDefault()
        const success = await onSave(changes)
        if (success) setChanges({})
        setSaved(Boolean(success))
      }}>
        <fieldset disabled={busy}>
          <legend>Pickup &amp; cab</legend>
          {preset('pickupPoint', 'Suggested pickup points', PICKUP_OPTIONS)}
          {field('pickupPoint', 'Pickup point', 180)}
          {preset('pickupTime', 'Pickup times on arrival day', timeOptions(booking.travelDate, ['07:00', '10:00', '14:00', '18:00']))}
          {field('pickupTime', 'Pickup date and time (IST)', 80)}
          {preset('cabType', 'Cab options for this package', cabOptions(packageType, booking.peopleCount))}
          {field('cabType', 'Cab type', 100)}
          {field('driverName', 'Driver name', 120)}
          {field('driverPhone', 'Driver phone', 32, { type: 'tel' })}
          {field('vehicleNumber', 'Vehicle number', 32)}
          {field('cabPhotoUrl', 'Cab photo URL (optional HTTPS image)', 500, { type: 'url' })}
          <a href={TRANSPORT_GUIDE} target="_blank" rel="noreferrer">Gaya Ji official transport guide</a>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Hotel stay</legend>
          <Presets label="Hotel shortlist for this package" options={options} onPick={(hotel) => update({
            hotelName: hotel.name, hotelAddress: hotel.address, hotelPhotoUrl: '',
          })} />
          {field('hotelName', 'Confirmed hotel', 180)}
          {field('hotelAddress', 'Hotel address', 300)}
          {field('hotelBookingRef', 'Hotel reservation reference', 100)}
          {field('hotelPhotoUrl', 'Hotel photo URL (optional HTTPS image)', 500, { type: 'url' })}
          {chosenHotel && <a href={chosenHotel.url} target="_blank" rel="noreferrer">View {chosenHotel.name} gallery</a>}
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Pind Daan &amp; daily plan</legend>
          {preset('ritualTime', 'Ritual times on Day 2', timeOptions(booking.travelDate, ['06:00', '07:30', '09:00', '11:00'], true))}
          {field('ritualTime', 'Pind Daan date and time (IST)', 80)}
          {preset('ritualMeetingPoint', 'Suggested ritual meeting points', RITUAL_POINTS)}
          {field('ritualMeetingPoint', 'Ritual meeting point', 180)}
          {field('priestName', 'Panda Ji name', 120)}
          {preset('dayOne', 'Day 1 itinerary presets', days.dayOne)}
          {field('dayOne', 'Day 1 plan', 600, { multiline: true })}
          {preset('dayTwo', 'Day 2 itinerary presets', days.dayTwo)}
          {field('dayTwo', 'Day 2 plan', 600, { multiline: true })}
          {preset('operatorNote', 'Traveller notice presets', TRAVEL_NOTES)}
          {field('operatorNote', 'Note for the traveller', 600, { multiline: true })}
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Sightseeing stops</legend>
          <p className="admin-trip-wide">Add up to four planned stops. Known destinations include a photo automatically. Each stop can have a custom name, note and photo.</p>
          <div className="admin-trip-wide traveller-actions">
            <button type="button" className="modal-btn" disabled={stops.length === 4} onClick={() => addStop()}>Add custom stop</button>
          </div>
          {stops.length < 4 && <Presets label="Add a Gaya or Bodh Gaya stop"
            options={PLACES_TO_VISIT.filter(({ name }) => !stops.some((stop) => stop.name === name))}
            onPick={({ name }) => addStop(name)} />}
          {stops.map((stop, index) => <div className="admin-trip-stop admin-trip-wide" key={nextStopId + index}>
            <strong>Stop {index + 1}</strong>
            <TripField label="Place name" value={stop.name} length={180} onChange={(value) => editStop(index, 'name', value)} />
            <TripField label="Timing or visit notes" value={stop.note} length={300} onChange={(value) => editStop(index, 'note', value)} />
            <TripField label="Stop photo URL (optional HTTPS image)" value={stop.photoUrl} length={500} type="url" onChange={(value) => editStop(index, 'photoUrl', value)} />
            <button type="button" className="modal-btn" onClick={() => update({ sightseeing: stops.filter((_, position) => position !== index) })}>Remove stop {index + 1}</button>
          </div>)}
        </fieldset>
        <div className="admin-trip-wide traveller-actions">
          <button className="modal-btn btn-primary" disabled={busy || !Object.keys(changes).length}>Save trip details</button>
          {saved && <p role="status">Trip details saved.</p>}
        </div>
      </form>
    </details>
  )
}
