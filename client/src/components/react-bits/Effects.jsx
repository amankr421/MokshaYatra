import React from 'react'

// SpotlightCard and GlareHover adapted from React Bits by David Haz.
// https://github.com/DavidHDev/react-bits · See LICENSE.md.
export function SpotlightCard({ children, className = '', as: Tag = 'div' }) {
  function trackLight(event) {
    if (event.pointerType === 'touch') return
    const card = event.currentTarget
    const bounds = card.getBoundingClientRect()
    card.style.setProperty('--spot-x', event.clientX - bounds.left + 'px')
    card.style.setProperty('--spot-y', event.clientY - bounds.top + 'px')
  }

  return <Tag className={['rb-spotlight', className].join(' ')} onPointerMove={trackLight}>{children}</Tag>
}

export function GlareHover({ children, className = '', as: Tag = 'div' }) {
  return <Tag className={['rb-glare', className].join(' ')}>{children}</Tag>
}
