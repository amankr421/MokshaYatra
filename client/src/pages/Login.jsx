import React, { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import AccessFrame from '../components/common/AccessFrame'

export default function Login() {
  const { login } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { state } = useLocation()
  const next = typeof state?.returnTo === 'string' && (['/#testimonials', '/#contact'].includes(state.returnTo) || /^\/(?:book|dashboard|payment|travel-packages)(?:[/?#]|$)/.test(state.returnTo))
    ? state.returnTo : '/dashboard'
  const [email, setEmail] = useState(state?.email || '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await login({ email, password })
      showToast('Welcome back!', 'success')
      navigate(next, { replace: true })
    } catch (err) {
      showToast(err.response?.data?.message || 'Could not sign in. Please try again.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccessFrame title="Welcome back" description="Sign in to manage your Gaya Ji pilgrimage.">
          {next.startsWith('/book') && <p className="form-options">Sign in to continue your booking.</p>}
          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="form-group">
              <div className="input-icon">
                <i className="fas fa-envelope"></i>
                <input type="email" placeholder="Email Address" aria-label="Email Address" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>
            <div className="form-group">
              <div className="input-icon">
                <i className="fas fa-lock"></i>
                <input type={showPassword ? 'text' : 'password'} placeholder="Password" aria-label="Password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="toggle-password" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((v) => !v)}>
                  <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
            </div>
            <div className="form-options">
              <Link to="/forgot-password" state={{ email }} className="forgot-password">Forgot your password?</Link>
            </div>
            <button type="submit" className="auth-btn" disabled={busy}>
              <span className="btn-text">{busy ? 'Signing in…' : 'Sign In'}</span>
            </button>
            <div className="auth-footer">
              <p>Don't have an account? <Link to="/register" state={{ returnTo: next }}>Create account</Link></p>
            </div>
          </form>
    </AccessFrame>
  )
}
