import React from 'react'
import { Link } from 'react-router-dom'
import { formatINR } from '../utils/adminHelpers'
import { TourPrice } from './TourPrice'

const amount = (paise) => formatINR(paise / 100)
const deadline = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' })

export default function CheckoutChoices({ price, pay, setPay, name }) {
  if (!price?.checkout) return null
  const { advancePaise, available, reason, balanceDeadline } = price.checkout
  const advance = pay === 'advance' && advancePaise != null
  if (!available) return <p className="planner-note" role="status">{reason} No payment is due now.</p>
  return <>
    <fieldset className="planner-fieldset"><legend>How would you like to pay?</legend>
      {advancePaise != null && <label className="tour-check"><input type="radio" name={name} checked={advance} onChange={() => setPay('advance')} />Pay advance · {amount(advancePaise)}</label>}
      <label className="tour-check"><input type="radio" name={name} checked={!advance} onChange={() => setPay('full')} />Pay in full · {amount(price.totalPaise)}</label>
    </fieldset>
    <dl className="tour-facts">
      <div><dt>Pay now</dt><dd><strong>{amount(advance ? advancePaise : price.totalPaise)}</strong></dd></div>
      <div><dt>Remaining balance</dt><dd>{amount(advance ? price.totalPaise - advancePaise : 0)}</dd></div>
      {advance && <div><dt>Balance due by</dt><dd>{deadline.format(new Date(balanceDeadline))} (India time)</dd></div>}
    </dl>
    <p>Checkout reserves your services for 30 minutes. Submit your transfer reference within that window. Confirmation follows verification.</p>
    <details className="direct-terms"><summary>Inclusions, exclusions and booking terms</summary><TourPrice price={price} showBreakdown={false} /></details>
    <label className="tour-check"><input required type="checkbox" /><span>I accept the booking terms and <Link to="/booking-policy" target="_blank" rel="noreferrer">booking and cancellation policy</Link>.</span></label>
  </>
}
