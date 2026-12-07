import React from 'react'

const TITLES = {
  dashboard: 'Overview', bookings: 'Bookings', payments: 'Payment review',
  enquiries: 'Contact enquiries', customers: 'Customers', reports: 'Booking reports', settings: 'Payment settings',
  reviews: 'Pilgrim reviews', website: 'Website content', notifications: 'Notifications',
  trash: 'Deleted bookings', security: 'Security',
  tourismInbox: 'Tourism enquiries & quotations', tourismDestinations: 'Destination management', tourismPackages: 'Tourism package management',
}

export default function TopBar({ section, searchQuery, onSearchChange }) {
  return (
    <div className="top-bar">
      <div className="page-title"><h1>{TITLES[section]}</h1></div>
      {!section.startsWith('tourism') && !['enquiries', 'settings', 'security', 'reports', 'reviews', 'website', 'notifications'].includes(section) && (
        <div className="search-bar">
          <input type="search" aria-label={section === 'customers' ? 'Search customers' : 'Search bookings'}
            placeholder={section === 'customers' ? 'Search name, email or mobile' : 'Search name, booking ID or UTR'} value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)} />
        </div>
      )}
    </div>
  )
}
