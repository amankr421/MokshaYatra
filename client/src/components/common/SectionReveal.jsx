import React, { useEffect, useRef } from 'react'

export default function SectionReveal({ children, as: Tag = 'div', id, className = '', delay = 0, motion = 'rise' }) {
  const ref = useRef(null)

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const element = ref.current
    element.dataset.reveal = 'pending'
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      element.dataset.reveal = 'shown'
      observer.disconnect()
    }, { threshold: 0.12 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return <Tag ref={ref} id={id} className={className} data-motion={motion} style={{ '--reveal-delay': delay + 'ms' }}>{children}</Tag>
}
