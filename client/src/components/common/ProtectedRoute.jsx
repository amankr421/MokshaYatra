import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

// Waits for the initial /api/auth/me check (loading) before deciding to
// redirect, so a logged-in user isn't bounced to /login on refresh just
// because the token check hasn't resolved yet.
export default function ProtectedRoute({ children }) {
  const { currentUser, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <div style={{ padding: '150px 20px', textAlign: 'center' }}>Loading...</div>
  }
  if (!currentUser) {
    return <Navigate to="/login" state={{ returnTo: location.pathname + location.search + location.hash }} replace />
  }
  return children
}
