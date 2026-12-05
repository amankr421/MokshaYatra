import React, { createContext, useContext, useEffect, useState } from 'react'
import { fetchAdminSession, loginAdmin, logoutAdmin } from '../services/api'

const AdminAuthContext = createContext(null)

export function AdminAuthProvider({ children }) {
  const [currentAdmin, setCurrentAdmin] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    localStorage.removeItem('mokshayatra_admin_token')
    localStorage.removeItem('mokshayatra_admin_profile')
    let active = true
    fetchAdminSession()
      .then(({ admin }) => { if (active) setCurrentAdmin(admin) })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function login(credentials) {
    const { admin } = await loginAdmin(credentials)
    setCurrentAdmin(admin)
    return admin
  }

  async function logout() {
    await logoutAdmin()
    setCurrentAdmin(null)
  }

  function sessionExpired() {
    setCurrentAdmin(null)
  }

  return (
    <AdminAuthContext.Provider value={{ currentAdmin, loading, login, logout, sessionExpired }}>
      {children}
    </AdminAuthContext.Provider>
  )
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext)
  if (!context) throw new Error('useAdminAuth must be used within AdminAuthProvider')
  return context
}
