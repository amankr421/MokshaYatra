import React, { useEffect, useState } from 'react'
import SectionReveal from '../common/SectionReveal'
import { SpotlightCard } from '../react-bits/Effects'
import { fetchReviews } from '../../services/api'
import SiteImage from '../common/SiteImage'
import ReviewForm from './ReviewForm'

const TESTIMONIALS = [
  { img: 'user1.jpeg', name: 'Ramesh Kumar', stars: 5, text: 'The spiritual experience at Vishnupad Temple was transformative. The Panda Ji arranged through MokshaYatra was knowledgeable and made the rituals meaningful.' },
  { img: 'user2.jpg', name: 'Priya Sharma', stars: 4.5, text: "Our family's journey to Gaya Ji was seamless with MokshaYatra. The accommodation was comfortable and the ritual guidance was authentic and respectful." },
  { img: 'user3.jpeg', name: 'Anil Verma', stars: 5, text: 'Performing Pind Daan for my father brought immense peace. The team at MokshaYatra handled everything with devotion and professionalism.' },
]

function Stars({ count }) {
  const full = Math.floor(count)
  const half = count % 1 !== 0
  return (
    <div className="testimonial-stars" role="img" aria-label={`${count} out of 5 stars`}>
      {Array.from({ length: full }).map((_, i) => <i className="fas fa-star" key={i} aria-hidden="true" />)}
      {half && <i className="fas fa-star-half-alt" aria-hidden="true" />}
    </div>
  )
}

export default function Testimonials() {
  const [reviews, setReviews] = useState([])
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchReviews(page, controller.signal).then(({ data, hasMore }) => {
      if (controller.signal.aborted) return
      if (!Array.isArray(data)) throw new Error('Invalid reviews response.')
      setReviews((previous) => page === 1 ? data : [...previous, ...data])
      setMore(hasMore)
    }).catch(() => { if (!controller.signal.aborted) setError('Could not load reviews.') })
    return () => controller.abort()
  }, [page, retry])

  return (
    <section className="testimonials pilgrim-section" id="testimonials" aria-labelledby="testimonials-title">
      <div className="container">
        <SectionReveal className="pilgrim-head">
          <h2 id="testimonials-title">Pilgrims Speak</h2>
        </SectionReveal>
        <ReviewForm />
        {reviews.length > 0 && <>
          <div className="testimonials-grid">
            {reviews.map((review) => <SpotlightCard as="figure" className="testimonial-card" key={review._id}>
              <span className="testimonial-quote" aria-hidden="true">“</span>
              <blockquote>{review.message}</blockquote>
              <figcaption><div><strong>{review.name}</strong><Stars count={review.rating} /></div></figcaption>
            </SpotlightCard>)}
          </div>
          {more && <button className="review-action" type="button" onClick={() => { setMore(false); setPage((value) => value + 1) }}>More reviews</button>}
        </>}
        {error && <p role="alert">{error} <button type="button" onClick={() => { setError(''); setRetry((value) => value + 1) }}>Retry</button></p>}
        <h3 className="review-samples-title">Sample testimonials</h3>
        <div className="testimonials-grid">
          {TESTIMONIALS.map((testimonial, index) => (
            <SectionReveal key={testimonial.name} delay={index * 100}>
              <SpotlightCard as="figure" className="testimonial-card">
                <span className="testimonial-quote" aria-hidden="true">“</span>
                <blockquote>{testimonial.text}</blockquote>
                <figcaption>
                  <SiteImage className="testimonial-avatar" src={`/assets/images/${testimonial.img}`} alt="" width="52" height="52" loading="lazy" />
                  <div><strong>{testimonial.name}</strong><Stars count={testimonial.stars} /></div>
                </figcaption>
              </SpotlightCard>
            </SectionReveal>
          ))}
        </div>
      </div>
    </section>
  )
}
