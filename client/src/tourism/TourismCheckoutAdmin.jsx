import React, { useEffect, useState } from 'react'
import { adminCheckout, getAvailability, getTourAdminCatalog, saveAvailability, saveCheckout, tourPricing } from './api'
import { indiaDay, offsetDate } from './PlannerControls'

const routes = { 'Gaya Ji': 'gaya-ji-darshan', 'Bodh Gaya': 'bodh-gaya-explorer', 'Both cities': 'gaya-bodh-gaya-complete-tour' }
const defaultBulkCapacity = 30

export function AvailabilityCalendar({ run, busy }) {
  const [day, setDay] = useState(indiaDay)
  const [data, setData] = useState(null)
  const [limits, setLimits] = useState({})
  const [bulk, setBulk] = useState(false)
  const [endDay, setEndDay] = useState('')
  const [bulkLimits, setBulkLimits] = useState({})
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!day) return
    const controller = new AbortController()
    setData(null); setMessage('')
    run(async () => {
      try {
        const result = await getAvailability(day, controller.signal)
        if (!controller.signal.aborted) {
          setData(result)
          setLimits(Object.fromEntries(result.capacities.map(({ resource, capacity }) => [resource, capacity])))
        }
      } catch (error) { if (!controller.signal.aborted) throw error }
    })
    return () => controller.abort()
  }, [day])
  const values = bulk ? Object.fromEntries((data?.resources || []).map(([id]) => [id, bulkLimits[id] ?? defaultBulkCapacity])) : limits
  const capacities = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ''))
  const setValues = bulk ? setBulkLimits : setLimits
  return <form className="tour-form" onSubmit={(event) => {
    event.preventDefault()
    if (!Object.keys(capacities).length) return
    if (bulk && !window.confirm('Apply the entered daily capacities to every date from ' + day + ' through ' + endDay + '?')) return
    run(async () => {
      const updated = await saveAvailability(day, capacities, bulk ? endDay : undefined)
      setData(updated)
      setLimits(Object.fromEntries(updated.capacities.map(({ resource, capacity }) => [resource, capacity])))
      setMessage(bulk ? 'Availability saved from ' + day + ' through ' + endDay + '.' : 'Availability saved.')
    })
  }}>
    <h3>Availability calendar</h3>
    <p>Enter confirmed inventory only. Zero closes a resource to new bookings. The booking limit caps total trips across vehicle categories.</p>
    <label className="tour-check"><input type="checkbox" checked={bulk} disabled={busy} onChange={(event) => {
      setBulk(event.target.checked)
      setEndDay(day)
      setBulkLimits({})
      setMessage('')
    }} />Apply to a date range</label>
    <div className="tour-actions">
      <button type="button" className="tour-button tour-button-outline" disabled={busy || day <= indiaDay()} aria-label="Previous day" onClick={() => setDay(offsetDate(day, -1))}>←</button>
      <label>{bulk ? 'Start date' : 'Travel date'}<input disabled={busy} required type="date" min={indiaDay()} max={data?.latestDay} value={day} onChange={(e) => setDay(e.target.value)} /></label>
      <button type="button" className="tour-button tour-button-outline" disabled={busy || !day || day >= data?.latestDay} aria-label="Next day" onClick={() => setDay(offsetDate(day, 1))}>→</button>
    </div>
    {bulk && <><label>End date<input required type="date" min={day} max={data?.maxRangeEnd} value={endDay} disabled={busy || !data}
      onChange={(event) => setEndDay(event.target.value)} /></label>
      <p>Each resource starts at {defaultBulkCapacity} per day. Review your confirmed capacity before saving. Clear a field to skip it or enter 0 to close it across the range. You can apply up to four calendar months, including both dates.</p></>}
    {data && <><div className="tour-form-grid">
      {data.resources.map(([id, label]) => <label key={id}>{label}<input type="number" min="0" max="999"
        value={values[id] ?? ''} onChange={(event) => {
          const { value } = event.target
          setValues((current) => ({ ...current, [id]: value === '' ? '' : Number(value) }))
        }} />
        {!bulk && <small>{data.capacities.find((row) => row.resource === id)?.reserved || 0} reserved or on hold</small>}</label>)}
    </div><button className="tour-button" disabled={busy || !Object.keys(capacities).length}>{bulk ? 'Save availability for date range' : 'Save availability'}</button></>}
    {message && <p role="status">{message}</p>}
  </form>
}

function PaymentPolicy({ rules, update }) {
  return <div className="tour-form-grid">
    <label className="tour-check"><input type="checkbox" checked={rules.advanceEnabled} onChange={(e) => update('advanceEnabled', e.target.checked)} />Offer advance payment</label>
    <label>Advance calculation<select value={rules.advanceType || 'percentage'} onChange={(e) => update('advanceType', e.target.value)}>
      <option value="percentage">Percentage of total</option><option value="fixed">Fixed amount</option>
    </select></label>
    {rules.advanceType === 'fixed' ? <label>Fixed advance in INR<input required type="number" min="1" step=".01" value={(rules.fixedAdvancePaise || 0) / 100}
      onChange={(e) => update('fixedAdvancePaise', Math.round(Number(e.target.value) * 100))} /></label>
      : <label>Advance percentage<input required type="number" min="1" max="100" value={rules.percentage} onChange={(e) => update('percentage', Number(e.target.value))} /></label>}
    {rules.advanceType !== 'fixed' && <label>Minimum advance in INR<input required type="number" min="0" max="1000000" step=".01" value={rules.minimumPaise / 100}
      onChange={(e) => update('minimumPaise', Math.round(Number(e.target.value) * 100))} /></label>}
    <label className="tour-check"><input type="checkbox" checked={!!rules.balanceAtCompletion} onChange={(e) => update('balanceAtCompletion', e.target.checked)} />Balance due on the last trip day</label>
    {!rules.balanceAtCompletion && <label>Balance due this many days before travel<input required type="number" min="0" max="30" value={rules.balanceDays} onChange={(e) => update('balanceDays', Number(e.target.value))} /></label>}
  </div>
}

export function DirectCheckoutSettings({ run, busy }) {
  const [draft, setDraft] = useState(null)
  const [options, setOptions] = useState(null)
  const [pricing, setPricing] = useState([])
  const [message, setMessage] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    run(async () => {
      try {
        const [settings, catalog, rates] = await Promise.all([adminCheckout(controller.signal), getTourAdminCatalog(controller.signal), tourPricing(controller.signal)])
        if (!controller.signal.aborted) { setDraft(settings); setOptions(catalog); setPricing(rates.packages) }
      } catch (error) { if (!controller.signal.aborted) throw error }
    })
    return () => controller.abort()
  }, [])
  if (!draft) return null
  const change = (key, value) => setDraft((current) => ({ ...current, [key]: value }))
  const profileFor = (area) => draft.custom[area] || { enabled: false, packageId: routes[area],
    basePaise: 0, vehicleId: 'sedan', maxDuration: 7, maxStopsPerDay: 6, maxDistanceKm: 80, maxHours: 8, included: [], allowedStops: [] }
  const updateProfile = (area, patch) => change('custom', { ...draft.custom, [area]: { ...profileFor(area), ...patch } })
  return <form className="tour-form" onSubmit={(event) => {
    event.preventDefault()
    run(async () => { setDraft(await saveCheckout(draft)); setMessage('Checkout rules saved.') })
  }}>
    <h3>Direct checkout</h3>
    <label className="tour-check"><input type="checkbox" checked={draft.closed} onChange={(e) => change('closed', e.target.checked)} />Pause new direct bookings</label>
    <PaymentPolicy rules={draft} update={change} />
    {Object.entries(routes).map(([area, id]) => {
      const pack = options.packages.find((item) => item.id === id)
      const bundled = pricing.find((item) => item.id === id)?.standard.addons.filter((extra) => extra.enabled && ['guide', 'meal', 'other'].includes(extra.kind)) || []
      const profile = profileFor(area)
      const stops = options.destinations.filter((place) => place.published &&
        (area === 'Both cities' || place.area === area))
      const updatePolicy = (value) => {
        const packages = { ...draft.packages }
        if (value) packages[id] = value
        else delete packages[id]
        change('packages', packages)
      }
      return <details key={id}><summary>{pack?.title || area} · payment and custom route</summary>
        <label className="tour-check"><input type="checkbox" checked={!!draft.packages[id]} onChange={(e) =>
          updatePolicy(e.target.checked ? { advanceEnabled: draft.advanceEnabled, percentage: draft.percentage, minimumPaise: draft.minimumPaise,
            balanceDays: draft.balanceDays, advanceType: draft.advanceType, fixedAdvancePaise: draft.fixedAdvancePaise, balanceAtCompletion: draft.balanceAtCompletion } : null)} />Use package-specific payment rules</label>
        {draft.packages[id] && <PaymentPolicy rules={draft.packages[id]} update={(key, value) => updatePolicy({ ...draft.packages[id], [key]: value })} />}
        <label className="tour-check"><input type="checkbox" checked={profile.enabled} onChange={(e) => updateProfile(area, { enabled: e.target.checked })} />Allow configured custom trips for {area}</label>
        {profile.enabled && <>
          <div className="tour-form-grid">
            <label>Custom base group price in INR<input required min="1" step=".01" type="number" value={profile.basePaise / 100}
              onChange={(e) => updateProfile(area, { basePaise: Math.round(Number(e.target.value) * 100) })} /></label>
            <label>Included vehicle<select value={profile.vehicleId || 'sedan'} onChange={(e) => updateProfile(area, { vehicleId: e.target.value })}>
              <option value="sedan">AC sedan</option><option value="vehicle-mpv">Family MPV</option><option value="vehicle-suv">Premium SUV</option>
            </select></label>
            <label>Maximum trip days<input required type="number" min="1" max="7" value={profile.maxDuration ?? 7}
              onChange={(e) => updateProfile(area, { maxDuration: Number(e.target.value) })} /></label>
            <label>Additional sightseeing per day in INR
              <input type="number" min="1" step=".01" value={profile.dayRatePaise == null ? '' : profile.dayRatePaise / 100}
                onChange={(e) => updateProfile(area, { dayRatePaise: e.target.value === '' ? null : Math.round(Number(e.target.value) * 100) })} />
              <small>The base covers {pack?.days.length || 1} day(s). Leave blank to use the approved additional sightseeing service rate.</small>
            </label>
            {[['maxStopsPerDay', 'Stops per day', 12], ['maxDistanceKm', 'Distance limit per day (km)', 150], ['maxHours', 'Sightseeing hours per day', 12]].map(([key, label, max]) => <label key={key}>{label}
              <input required type="number" min="1" max={max} value={profile[key]} onChange={(e) => updateProfile(area, { [key]: Number(e.target.value) })} />
            </label>)}
          </div>
          {area === 'Both cities' && <label className="tour-check"><input type="checkbox" checked={!!profile.allowMixedDay}
            onChange={(e) => updateProfile(area, { allowMixedDay: e.target.checked })} />Allow same-day visits in both cities after verifying the route</label>}
          <label>Base inclusions, one per line<textarea rows={3} value={profile.included.join('\n')}
            onChange={(e) => updateProfile(area, { included: e.target.value.split('\n') })} /></label>
          <fieldset><legend>Include these priced services at no extra charge</legend>
            {bundled.map((extra) => <label className="tour-check" key={extra.id}><input type="checkbox"
              checked={(profile.includedAddons || []).includes(extra.id)}
              onChange={(e) => updateProfile(area, { includedAddons: e.target.checked
                ? [...(profile.includedAddons || []), extra.id] : profile.includedAddons.filter((id) => id !== extra.id) })} />{extra.label}</label>)}
          </fieldset>
          <fieldset><legend>Stops approved for this route</legend>
            <p>Only approve stops the operator can serve within the daily distance and time limits. When verified coordinates are available, checkout also checks the minimum distance between stops.</p>
            {stops.map((place) => <label className="tour-check" key={place.id}><input type="checkbox" checked={profile.allowedStops.includes(place.id)} onChange={(e) =>
              updateProfile(area, { allowedStops: e.target.checked ? [...profile.allowedStops, place.id] : profile.allowedStops.filter((stop) => stop !== place.id) })} />{place.title}</label>)}
          </fieldset>
        </>}
      </details>
    })}
    <button className="tour-button" disabled={busy}>Save checkout rules</button>
    {message && <p role="status">{message}</p>}
  </form>
}
