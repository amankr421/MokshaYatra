import React, { useEffect, useId, useRef, useState } from 'react'
import { formatDate } from '../utils/adminHelpers'
import { previewTour } from './api'
import { offsetDate } from './PlannerControls'

const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthOf = (day) => day ? day.slice(0, 7) + '-01' : ''

export function useBookingDraft(fields, token) {
  const [month, setMonth] = useState('')
  const [revision, setRevision] = useState(0)
  const [response, setResponse] = useState(null)
  const key = fields ? JSON.stringify({ ...fields, month: month || monthOf(fields.date) || undefined }) : ''
  useEffect(() => {
    if (!key || !token) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      previewTour(JSON.parse(key), token, controller.signal).then((data) => {
        if (!controller.signal.aborted) setResponse({ key, revision, data })
      }).catch(() => {
        if (!controller.signal.aborted) setResponse({ key, revision, error: true })
      })
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [key, token, revision])
  const current = response?.key === key && response.revision === revision ? response : null
  return { data: current?.data, lastResult: response?.data, pending: !!key && !current, error: current?.error, setMonth,
    refresh: () => setRevision((value) => value + 1) }
}

export function TravelCalendar({ label, date, onDate, check, disabled }) {
  const result = check.data || check.lastResult
  const month = result?.month
  const [expanded, setExpanded] = useState(false)
  const calendar = useRef(null)
  const trigger = useRef(null)
  const id = useId()
  const open = expanded && !disabled
  useEffect(() => {
    if (!open) return
    function dismissOutside(event) {
      if (!calendar.current?.contains(event.target)) setExpanded(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
    }
  }, [open])
  const next = month && monthOf(offsetDate(month, 32))
  const previous = month && monthOf(offsetDate(month, -1))
  const days = month && (Date.parse(next) - Date.parse(month)) / 86400000
  const available = new Set(result?.availableDates || [])
  function select(day) {
    onDate(day)
    setExpanded(false)
    trigger.current?.focus()
  }
  return <div ref={calendar} className="booking-calendar" data-booking-field="date" onKeyDown={(event) => {
    if (event.key !== 'Escape' || !open) return
    event.stopPropagation()
    setExpanded(false)
    trigger.current?.focus()
  }}>
    <span id={id + '-label'} className="booking-calendar-label">{label}</span>
    <button className="booking-calendar-trigger" ref={trigger} type="button" disabled={disabled}
      aria-labelledby={id + '-label ' + id + '-value'} aria-controls={open ? id : undefined}
      aria-expanded={open} onClick={() => setExpanded(!open)}>
      <span id={id + '-value'}>{disabled ? 'Flexible dates' : date ? formatDate(date) : 'Choose an available date'}</span>
      <i className="far fa-calendar-alt" aria-hidden="true" />
    </button>
    {open && <div id={id} className="booking-calendar-panel" role="group" aria-label="Availability calendar">
      {month && <><div className="booking-calendar-nav">
        <button type="button" aria-label="Previous month" disabled={previous < monthOf(result.earliest)} onClick={() => check.setMonth(previous)}>‹</button>
        <strong>{monthLabel.format(new Date(month))}</strong>
        <button type="button" aria-label="Next month" disabled={next > monthOf(result.latest)} onClick={() => check.setMonth(next)}>›</button>
      </div>
      <div className="booking-calendar-grid" role="group" aria-label="Start dates">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <small key={day}>{day}</small>)}
        {Array.from({ length: (new Date(month).getUTCDay() + 6) % 7 }, (_, index) => <span key={'blank-' + index} />)}
        {Array.from({ length: days }, (_, index) => {
          const day = offsetDate(month, index)
          const bookable = available.has(day)
          return <button type="button" key={day} disabled={!bookable || check.pending || check.error} aria-pressed={date === day}
            aria-label={formatDate(day) + (bookable ? ', available' : ', unavailable')} onClick={() => select(day)}>{index + 1}</button>
        })}
      </div>
      <small>{available.size ? 'Choose an enabled date. Availability reflects your current selections.' : 'No matching start dates this month. Browse another month or change your selections.'}</small></>}
      {check.pending && <p role="status">Checking dates and services…</p>}
      {check.error && <p role="alert">Couldn’t check availability. <button type="button" onClick={check.refresh}>Retry</button></p>}
    </div>}
  </div>
}

export function BookingIssues({ issues, date, suggestions = [], go, actions = {}, review }) {
  if (!issues.length) return null
  return <section className="booking-issues" aria-label={review ? "Let's finalize your trip" : 'Check these selections'}>
    <h4>{review ? "Let's finalize your trip" : 'Check these selections'}</h4>
    <ul>{issues.map((entry, index) => <li key={entry.field + entry.message + index}>
      <span>{entry.message}{entry.dates?.length ? ' on ' + entry.dates.map(formatDate).join(', ') + '.' : ''}
        {entry.alternative && !entry.vehicle && !entry.replacement && ' Try ' + entry.alternative + '.'}</span>
      {(review || entry.field !== 'date') && <button type="button" className="booking-issue-link" onClick={() => go(entry.rooms ? 'rooms' : entry.field)}>Fix Now</button>}
      {entry.vehicle && actions.vehicle && <button type="button" className="booking-issue-link" onClick={() => actions.vehicle(entry.vehicle)}>Choose {entry.alternative}</button>}
      {entry.removeStop && actions.removeStop && <button type="button" className="booking-issue-link" onClick={() => actions.removeStop(entry.removeStop)}>Remove this stop</button>}
      {entry.rooms && actions.rooms && <button type="button" className="booking-issue-link" onClick={() => actions.rooms(entry.rooms)}>Use {entry.rooms} room(s)</button>}
      {entry.replacement && actions.replace && <button type="button" className="booking-issue-link" onClick={() => actions.replace(entry.field, entry.replacement)}>Choose {entry.alternative}</button>}
    </li>)}</ul>
    {date && suggestions.length > 0 && actions.date && issues.some((entry) => entry.field === 'date' || entry.dates) &&
      <div className="tour-actions"><strong>Nearest matching dates</strong>
        {suggestions.map((day) => <button key={day} type="button" className="booking-issue-link" onClick={() => actions.date(day)}>{formatDate(day)}</button>)}</div>}
  </section>
}

export function focusBookingField(form, field) {
  requestAnimationFrame(() => {
    const element = form.current?.querySelector('[data-booking-field="' + field + '"]')
    if (!element) return
    element.scrollIntoView({ block: 'center' })
    element.querySelector('input:not(:disabled), select:not(:disabled), button:not(:disabled), textarea')?.focus({ preventScroll: true })
    element.animate([{ outline: '3px solid #b6812d' }, { outline: '3px solid transparent' }], { duration: 1500 })
  })
}

export const choiceStatus = (entry, chosen) => ({ disabled: Boolean(entry?.reason) && !chosen, status: entry?.reason || (entry?.available ? 'Available for your dates' : '') })
