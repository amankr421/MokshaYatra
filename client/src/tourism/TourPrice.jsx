import React from 'react'
import { formatINR } from '../utils/adminHelpers'

const currency = (paise) => formatINR(paise / 100)

export function TourPrice({ price, showBreakdown = true, showTerms = true }) {
  return <div className="tour-prose">
    {showBreakdown && <dl className="tour-facts">
      {price.items.map((item, index) => <div key={index}><dt>{item.label}{item.quantity > 1 && <small> · {item.quantity} × {currency(item.ratePaise)}</small>}</dt><dd>{currency(item.amountPaise)}</dd></div>)}
      <div><dt>Total</dt><dd><strong>{currency(price.totalPaise)}</strong></dd></div>
    </dl>}
    {showTerms && !!price.inclusions?.length && <><h4>Included</h4>{Array.isArray(price.inclusions) ? <ul>{price.inclusions.map((line) => <li key={line}>{line}</li>)}</ul> : <p className="tour-preserve-lines">{price.inclusions}</p>}</>}
    {showTerms && !!price.exclusions?.length && <><h4>Excluded</h4>{Array.isArray(price.exclusions) ? <ul>{price.exclusions.map((line) => <li key={line}>{line}</li>)}</ul> : <p className="tour-preserve-lines">{price.exclusions}</p>}</>}
    {showTerms && price.terms && <><h4>Booking terms</h4><p className="tour-preserve-lines">{price.terms}</p></>}
  </div>
}
