import React, { useEffect } from 'react'
import { Link } from 'react-router-dom'

const POLICIES = {
  privacy: {
    title: 'Privacy',
    content: [
      ['What the site collects', 'When you submit a booking request or enquiry, the site records your name, contact details and the information you enter. If you submit a UPI transfer for review, it records the transaction reference and amount.'],
      ['How the information is used', 'MokshaYatra uses these details to respond to enquiries, coordinate requested trips and review payments. Authorized operators may contact you using the details provided. If the site offers the optional assistant, chat messages are sent to the AI service to generate a reply. Keep payment references and personal information out of the chat.'],
      ['Questions about your information', 'Contact MokshaYatra using the enquiry form to ask about the information you submitted or request a correction or deletion. Include your booking reference if you have one.'],
    ],
  },
  terms: {
    title: 'Terms of use',
    content: [
      ['Booking requests', 'Package listings help you plan your journey. Check the final itinerary, inclusions, price and availability with the team before accepting a booking.'],
      ['Payments and receipts', 'Where manual UPI is offered, use the payment instructions presented for your specific booking. Save your UPI reference. The team reviews the actual transfer before issuing a payment receipt.'],
    ],
  },
  booking: {
    title: 'Booking and cancellation',
    content: [
      ['Checking availability', 'A request is confirmed when the team confirms the travel date and package. Keep your booking reference for any changes.'],
      ['Changes, cancellation and refunds', 'Ask the team for the cancellation and refund terms for your package before making a payment. To request a change or cancellation, contact the team with your booking reference and travel date. The team will explain any applicable charges and refund arrangements.'],
    ],
  },
}

export default function Policies({ kind }) {
  const { title, content } = POLICIES[kind]
  useEffect(() => {
    const original = document.title
    document.title = `${title} | MokshaYatra`
    return () => { document.title = original }
  }, [title])
  return (
    <main className="site-info-page motion-page">
      <h1>{title}</h1>
      {content.map(([heading, text]) => <section key={heading}><h2>{heading}</h2><p>{text}</p></section>)}
      <Link to="/#contact">Contact MokshaYatra</Link>
    </main>
  )
}
