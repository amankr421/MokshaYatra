import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import SectionReveal from '../common/SectionReveal'

const questions = [
  ['booking', 'How do I book?', 'Sign in, select a package and enter your travel date and group size. We use the contact details from your account.'],
  ['booking', 'When is my trip confirmed?', 'The team checks availability and verifies any required advance. My Bookings shows the latest booking and payment status.'],
  ['payment', 'Do I need to upload a payment screenshot?', 'When manual payments are available, submit the amount and transaction reference after paying by UPI or bank transfer. The team checks the actual credit.'],
  ['payment', 'Can I pay in instalments?', 'When payments are enabled, you can submit an advance and pay the remaining balance later. My Bookings shows verified payments, receipts and the amount still due.'],
  ['travel', 'Where do I see my pickup and hotel details?', 'Open View trip & payments in My Bookings. The Hotel, Cab & Pickup and Itinerary tabs show the arrangements once the team saves them.'],
  ['booking', 'बुकिंग के लिए क्या साइन इन करना ज़रूरी है?', 'हाँ। अकाउंट बनाकर साइन इन करें, फिर पैकेज, यात्रा की तारीख और यात्रियों की संख्या चुनें।', 'hi'],
]
const topics = [['all', 'All questions'], ['booking', 'Booking'], ['payment', 'Payments'], ['travel', 'Your trip']]

export default function FAQ() {
  const [topic, setTopic] = useState('all')
  const [open, setOpen] = useState(0)

  return (
    <section id="faq" className="pilgrim-section faq-section" aria-labelledby="faq-title">
      <div className="container faq-layout">
        <SectionReveal className="pilgrim-head faq-intro">
          <h2 id="faq-title">Frequently asked questions</h2>
          <p>Need help planning your family’s visit?</p>
          <Link className="pilgrim-link" to="/#contact">Ask us a question <span aria-hidden="true">→</span></Link>
        </SectionReveal>
        <SectionReveal>
          <div className="faq-topics" role="group" aria-label="Filter questions">
            {topics.map(([id, label]) => <button key={id} type="button" aria-pressed={topic === id}
              onClick={() => { setTopic(id); setOpen(null) }}>{label}</button>)}
          </div>
          {questions.map(([category, question, answer, lang], index) => (topic === 'all' || topic === category) &&
            <div className="faq-item" key={question} lang={lang} data-open={open === index}>
              <h3><button type="button" aria-controls={`faq-answer-${index}`}
                aria-expanded={open === index} onClick={() => setOpen(open === index ? null : index)}>
                {question}<span aria-hidden="true">+</span>
              </button></h3>
              <div className="faq-answer" id={`faq-answer-${index}`} aria-hidden={open !== index}><p>{answer}</p></div>
            </div>)}
        </SectionReveal>
      </div>
    </section>
  )
}
