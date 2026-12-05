import React, { createContext, useContext, useEffect, useState } from 'react'
import { registerUser, loginUser, fetchCurrentUser } from '../services/api'

// Phase 3: real backend auth (JWT), replacing the original's client-only
// localStorage auth. Same UI/behavior from the person's point of view —
// only the token itself lives in localStorage now, not the password.
const TOKEN_KEY = 'mokshayatra_token'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY)
    if (!token) {
      setLoading(false)
      return
    }
    fetchCurrentUser(token)
      .then((data) => {
        if (localStorage.getItem(TOKEN_KEY) === token) setCurrentUser(data.user)
      })
      .catch(() => {
        if (localStorage.getItem(TOKEN_KEY) === token) localStorage.removeItem(TOKEN_KEY)
      })
      .finally(() => setLoading(false))
  }, [])

  async function register({ firstName, lastName, email, phone, password }) {
    const data = await registerUser({ firstName, lastName, email, phone, password })
    logout()
    return data
  }

  async function login({ email, password }) {
    const data = await loginUser({ email, password })
    localStorage.setItem(TOKEN_KEY, data.token)
    setCurrentUser(data.user)
    return data.user
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY)
    setCurrentUser(null)
  }

  function getToken() {
    return currentUser ? localStorage.getItem(TOKEN_KEY) : null
  }

  return (
    <AuthContext.Provider value={{ currentUser, loading, register, login, logout, getToken }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
