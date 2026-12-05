import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAdminAuth } from '../../context/AdminAuthContext'

export default function ProtectedAdminRoute({ children }) {
  const { currentAdmin, loading } = useAdminAuth()
  if (loading) return <p role="status">Checking admin session…</p>
  if (!currentAdmin) {
    return <Navigate to="/admin/login" replace />
  }
  return children
}
