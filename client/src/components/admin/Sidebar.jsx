import React from 'react'

const ITEMS = [
  ['dashboard', 'fa-chart-line', 'Overview'],
  ['bookings', 'fa-book-open', 'Bookings'],
  ['trash', 'fa-trash-alt', 'Deleted bookings'],
  ['payments', 'fa-credit-card', 'Payments'],
  ['security', 'fa-shield-alt', 'Security'],
  ['enquiries', 'fa-envelope', 'Enquiries'],
  ['notifications', 'fa-bell', 'Notifications'],
  ['tourismInbox', 'fa-compass', 'Tourism management'],
  ['tourismDestinations', 'fa-map-marker-alt', 'Destinations'],
  ['tourismPackages', 'fa-suitcase', 'Travel packages'],
  ['customers', 'fa-users', 'Customers'],
  ['reports', 'fa-chart-bar', 'Reports'],
  ['reviews', 'fa-comment', 'Pilgrim reviews'],
  ['website', 'fa-images', 'Website content'],
  ['settings', 'fa-sliders-h', 'Payment settings'],
]

export default function Sidebar({ activeSection, onSelectSection, admin, onLogout }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header"><div className="sidebar-logo"><span aria-hidden="true">ॐ</span><h2>MokshaYatra</h2></div></div>
      <nav className="sidebar-menu" aria-label="Admin sections">
        {ITEMS.map(([id, icon, label]) => (
          <button type="button" key={id} className={`menu-item ${activeSection === id ? 'active' : ''}`}
            aria-current={activeSection === id ? 'page' : undefined} onClick={() => onSelectSection(id)}>
            <i aria-hidden="true" className={`fas ${icon}`}></i><span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-footer">
        <div className="admin-info"><h4>{admin.name}</h4><p>{admin.email}</p></div>
        <button type="button" className="logout-btn" onClick={onLogout}>Sign out</button>
      </div>
    </aside>
  )
}
