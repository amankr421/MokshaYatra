import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAdminAuth } from '../../context/AdminAuthContext'
import AccessFrame from '../../components/common/AccessFrame'

// Ported from admin/admin-login.html. Phase 3: now wired to the real
// POST /api/admin/login backend route.
export default function AdminLogin() {
  const { login } = useAdminAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login({ email, password, ...(code ? { code } : {}) })
      navigate('/admin/dashboard')
    } catch (err) {
      setError(err.response?.data?.message || 'Could not sign in. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccessFrame title="Admin Login" description="Manage bookings, payment reviews and receipts." admin>
      <form className="auth-form" onSubmit={handleSubmit}>
        <div className="form-group access-field">
          <label htmlFor="admin-email">Email Address</label>
          <input type="email" id="admin-email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="form-group access-field">
          <label htmlFor="admin-password">Password</label>
          <input type="password" id="admin-password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="form-group access-field">
          <label htmlFor="admin-code">Authenticator code (if enabled)</label>
          <input id="admin-code" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
        <div className="form-group">
          <button type="submit" className="auth-btn" disabled={busy}><i className="fas fa-sign-in-alt" aria-hidden="true"></i> {busy ? 'Signing in…' : 'Login'}</button>
        </div>
        {error && <div role="alert" className="login-error" style={{ display: 'block' }}>{error}</div>}
      </form>

    </AccessFrame>
  )
}
