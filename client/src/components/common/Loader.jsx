import React, { useEffect, useState } from 'react'
import '../../styles/loader.css'

export default function Loader() {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => setVisible(false), reducedMotion ? 250 : 1150)
    return () => clearTimeout(timer)
  }, [])

  if (!visible) return null

  return (
    <div className="journey-loader" role="status">
      <div className="journey-loader-content">
        <div className="journey-medallion" aria-hidden="true">
          <div className="journey-mandala">
            {Array.from({ length: 12 }, (_, petal) => (
              <span key={petal} style={{ '--petal-angle': `${petal * 30}deg`, '--petal-delay': `${petal * 25}ms` }} />
            ))}
          </div>
          <div className="journey-diya"><span /></div>
        </div>
        <p className="journey-wordmark" aria-hidden="true">MokshaYatra</p>
        <p className="journey-loading-text">Preparing your journey</p>
      </div>
    </div>
  )
}
