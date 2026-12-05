import React from 'react'

export default function EmptyStateSection({ icon, title, text }) {
  return (
    <div className="empty-state">
      <i className={`fas ${icon}`}></i>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  )
}
