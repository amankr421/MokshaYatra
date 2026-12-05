import React, { useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import AccessFrame from '../components/common/AccessFrame'

function passwordStrength(password) {
  if (!password) return null
  let score = 0
  if (password.length >= 8) score++
  if (/[a-z]/.test(password)) score++
  if (/[A-Z]/.test(password)) score++
  if (/[0-9]/.test(password)) score++
  if (/[^A-Za-z0-9]/.test(password)) score++
  if (score >= 4) return { label: 'Strong', className: 'strong' }
  if (score >= 2) return { label: 'Medium', className: 'medium' }
  return { label: 'Weak', className: 'weak' }
}

export default function Register() {
  const { register } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { state } = useLocation()
  const [form, setForm] = useState({
    firstName: '', lastName: '', email: '', phone: '', password: '', confirmPassword: '',
  })
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)

  const strength = useMemo(() => passwordStrength(form.password), [form.password])
  const confirmError = form.confirmPassword && form.password !== form.confirmPassword
    ? 'Passwords do not match' : ''

  function set(field) {
    return (e) => setForm({ ...form, [field]: e.target.value })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (confirmError) {
      showToast(confirmError, 'error')
      return
    }
    if (form.password.length < 8) {
      showToast('Use at least 8 characters for your password.', 'error')
      return
    }
    if (!agree) {
      showToast('Please agree to the Terms of Service and Privacy Policy.', 'error')
      return
    }
    setBusy(true)
    try {
      await register(form)
      showToast('Account created. Sign in to continue.', 'success')
      navigate('/login', { replace: true, state: { email: form.email, returnTo: state?.returnTo } })
    } catch (err) {
      showToast(err.response?.data?.message || 'Could not create account. Please try again.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccessFrame title="Create your account" description="Plan your pilgrimage and keep your bookings in one place.">
          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="form-row">
              <div className="form-group">
                <div className="input-icon">
                  <i className="fas fa-user"></i>
                  <input type="text" placeholder="First Name" required value={form.firstName} onChange={set('firstName')} />
                </div>
              </div>
              <div className="form-group">
                <div className="input-icon">
                  <i className="fas fa-user"></i>
                  <input type="text" placeholder="Last Name" required value={form.lastName} onChange={set('lastName')} />
                </div>
              </div>
            </div>

            <div className="form-group">
              <div className="input-icon">
                <i className="fas fa-envelope"></i>
                <input type="email" placeholder="Email Address" required value={form.email} onChange={set('email')} />
              </div>
            </div>

            <div className="form-group">
              <div className="input-icon">
                <i className="fas fa-phone"></i>
                <input type="tel" placeholder="Phone Number" required value={form.phone} onChange={set('phone')} />
              </div>
            </div>

            <div className="form-group">
              <div className="input-icon">
                <i className="fas fa-lock"></i>
                <input type={showPassword ? 'text' : 'password'} placeholder="Password" required minLength={8}
                  autoComplete="new-password" aria-describedby="register-password-hint" value={form.password} onChange={set('password')} />
                <button type="button" className="toggle-password" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((v) => !v)}>
                  <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
              <small id="register-password-hint">Use at least 8 characters.</small>
              {strength && (
                <div className="password-strength" style={{ display: 'block' }}>
                  <div className="strength-bar"><div className={`strength-fill ${strength.className}`}></div></div>
                  <span className="strength-text">{strength.label}</span>
                </div>
              )}
            </div>

            <div className="form-group">
              <div className="input-icon">
                <i className="fas fa-lock"></i>
                <input type={showConfirm ? 'text' : 'password'} placeholder="Confirm Password" required value={form.confirmPassword} onChange={set('confirmPassword')} />
                <button type="button" className="toggle-password" aria-label={showConfirm ? 'Hide confirmation' : 'Show confirmation'} onClick={() => setShowConfirm((v) => !v)}>
                  <i className={`fas ${showConfirm ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
              <span className="error-message">{confirmError}</span>
            </div>

            <div className="form-options">
              <label className="checkbox-container">
                <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span className="checkmark"></span>
                <span>I agree to the <Link to="/terms">Terms of Service</Link> and <Link to="/privacy">Privacy Policy</Link></span>
              </label>
            </div>

            <button type="submit" className="auth-btn" disabled={busy}>
              <span className="btn-text">{busy ? 'Creating account…' : 'Create Account'}</span>
            </button>

            <div className="auth-footer">
              <p>Already have an account? <Link to="/login" state={{ returnTo: state?.returnTo }}>Sign in</Link></p>
            </div>
          </form>
    </AccessFrame>
  )
}
