import React, { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AccessFrame from '../components/common/AccessFrame'
import { useAuth } from '../context/AuthContext'
import { requestPasswordReset, resetCustomerPassword } from '../services/api'

function LoginLink() {
  return <p className="auth-footer"><Link to="/login">Back to sign in</Link></p>
}

export function ForgotPassword() {
  const { state } = useLocation()
  const [email, setEmail] = useState(state?.email || '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      const result = await requestPasswordReset(email.trim())
      setMessage(result.message)
    } catch (err) {
      setError(err.response?.data?.message || 'Could not request a reset link. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <AccessFrame title="Forgot your password?" description="Enter the email address you used to create your MokshaYatra account.">
    {message ? <p role="status">{message}</p> : <form className="auth-form" onSubmit={submit}>
      <label className="access-field form-group">Email address
        <input type="email" name="email" autoComplete="username" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <button type="submit" className="auth-btn" disabled={busy}>{busy ? 'Requesting…' : 'Request reset link'}</button>
      {error && <p className="login-error" role="alert">{error}</p>}
    </form>}
    <LoginLink />
  </AccessFrame>
}

function PasswordField({ label, value, onChange, helpId }) {
  const [visible, setVisible] = useState(false)
  return <div className="form-group">
    <div className="input-icon">
      <i className="fas fa-lock" aria-hidden="true" />
      <input type={visible ? 'text' : 'password'} aria-label={label} placeholder={label} value={value}
        autoComplete="new-password" required aria-describedby={helpId} onChange={(event) => onChange(event.target.value)} />
      <button type="button" className="toggle-password" aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} onClick={() => setVisible(!visible)}>
        <i className={`fas ${visible ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true" />
      </button>
    </div>
  </div>
}

export function ResetPassword() {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [token, setToken] = useState(() => new URLSearchParams(hash.slice(1)).get('token'))
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  const validToken = typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token)

  useEffect(() => {
    if (hash) navigate('/reset-password', { replace: true })
  }, [hash, navigate])

  async function submit(event) {
    event.preventDefault()
    if (busy || !validToken) return
    if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
      setError('Use at least 8 characters and no more than 72 UTF-8 bytes.')
      return
    }
    if (password !== confirm) {
      setError('The passwords do not match.')
      return
    }
    setError('')
    setBusy(true)
    try {
      await resetCustomerPassword(token, password)
      setToken(null)
      setPassword('')
      setConfirm('')
      logout()
      setSuccess(true)
    } catch (err) {
      setError(err.response?.data?.message || 'Could not change your password. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <AccessFrame title={success ? 'Password updated' : 'Reset your password'}
    description={success ? 'Your previous sessions have ended. Sign in with your new password.' : 'Choose a new password for your MokshaYatra account.'}>
    {!success && (validToken ? <form className="auth-form" onSubmit={submit}>
      <p className="form-options" id="recovery-password-hint">Use at least 8 characters. A unique passphrase works well.</p>
      <PasswordField label="New password" value={password} onChange={setPassword} helpId="recovery-password-hint" />
      <PasswordField label="Confirm new password" value={confirm} onChange={setConfirm} />
      <button type="submit" className="auth-btn" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
      {error && <p className="login-error" role="alert">{error}</p>}
    </form> : <p className="login-error" role="alert">This reset link is missing or invalid. Request a new link.</p>)}
    {success && <p role="status">Your password was changed successfully.</p>}
    {!success && <p className="auth-footer"><Link to="/forgot-password">Request a new reset link</Link></p>}
    <LoginLink />
  </AccessFrame>
}
