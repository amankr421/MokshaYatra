import React from 'react'
import { formatINR } from '../../utils/adminHelpers'

export default function StatsGrid({ stats }) {
  const cards = [
    ['Total bookings', stats.totalBookings, 'blue', 'fa-book-open'],
    ['Verified payments · live', formatINR(stats.totalRevenue), 'green', 'fa-rupee-sign', stats.demoRevenue],
    ['Pending approvals', stats.pendingPayments, 'orange', 'fa-hourglass-half'],
    ['Outstanding balance · live', formatINR(stats.outstandingBalance), 'orange', 'fa-wallet', stats.demoOutstandingBalance],
  ]
  return (
    <div className="stats-grid">
      {cards.map(([label, value, color, icon, demoAmount]) => (
        <div className={`stat-card ${color}`} key={label}>
          <div className="stat-header">
            <div>
              <div className="stat-label">{label}</div>
              <div className="stat-value">{value}</div>
              {demoAmount > 0 && <div className="admin-demo-amount">Demo · {formatINR(demoAmount)}</div>}
            </div>
            <div className="stat-icon"><i aria-hidden="true" className={`fas ${icon}`}></i></div>
          </div>
        </div>
      ))}
    </div>
  )
}
