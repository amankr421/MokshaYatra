import React from 'react'
import { TourPhoto } from './visuals'
import { formatINR } from '../utils/adminHelpers'

export const vehicles = [
  { id: 'sedan', label: 'AC Sedan', image: 'sedan', description: 'Dzire or equivalent' },
  { id: 'vehicle-mpv', label: 'Family MPV', image: 'mpv', description: 'Ertiga or equivalent' },
  { id: 'vehicle-suv', label: 'Premium SUV', image: 'suv', description: 'Innova or equivalent' },
  { id: 'tempo', label: 'Tempo Traveller', image: 'tempo', description: 'Passenger and luggage capacity confirmed for your group' },
]

export const stays = [
  { id: 'none', label: 'No hotel', description: 'I’ll arrange my own stay' },
  { id: 'hotel-budget', label: 'Budget Hotel', image: 'budget', description: 'Simple room and private bathroom' },
  { id: 'hotel-standard', label: 'Standard Hotel', image: 'standard', description: 'Air conditioning and private bathroom' },
  { id: 'hotel-premium', label: 'Premium Hotel', image: 'premium', description: 'Larger room and upgraded facilities' },
]

export const rateText = (extra) => extra ? formatINR(extra.amountPaise / 100) : ''
export const indiaDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
export const offsetDate = (date, days) => date ? new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10) : ''

export function ChoiceCards({ title, choices, value, onChange, name }) {
  return <fieldset className="planner-fieldset"><legend>{title}</legend>
    <div className="planner-cards">{choices.map((choice) => <label key={choice.id} className="planner-card">
      <input type="radio" name={name} value={choice.id} checked={value === choice.id} onChange={() => onChange(choice.id)} disabled={choice.disabled} />
      {choice.photo ? <TourPhoto photo={choice.photo} sizes="(max-width: 650px) 45vw, 220px" alt="" />
        : choice.image && <img src={'/images/trip-planner/' + choice.image + '.webp'} width="640" height="400" loading="lazy" alt="" />}
      <span className="planner-card-copy"><strong>{choice.label}</strong><small>{choice.description}</small>
        {choice.details && <small>{choice.details}</small>}
        {choice.rate && <span className="planner-rate">{choice.rate}</span>}
        {choice.status && <small className="planner-choice-status">{choice.status}</small>}
      </span>
    </label>)}</div>
  </fieldset>
}

export function TravellerCounter({ label, value, min, max, onChange }) {
  return <div className="planner-counter">
    <span>{label}</span>
    <div>
      <button type="button" aria-label={'Remove one ' + label.toLowerCase()} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output aria-label={label} aria-live="polite">{value}</output>
      <button type="button" aria-label={'Add one ' + label.toLowerCase()} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  </div>
}

export function Progress({ labels, step }) {
  return <ol className="hybrid-steps" aria-label="Booking progress">{labels.map((label, index) =>
    <li key={label} aria-current={step === index ? 'step' : undefined} data-completed={index < step}>
      <span aria-hidden="true">{index < step ? '✓' : index + 1}</span>{label}
    </li>)}</ol>
}
