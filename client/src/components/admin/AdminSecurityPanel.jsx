import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { changeAdminPassword, revokeAdminAccess } from '../../services/api'
import AdminVerificationFields from './AdminVerificationFields'

const emptyAuth = { password: '', code: '' }

export default function AdminSecurityPanel({ admin, sessionExpired }) {
  const navigate = useNavigate()
  const [action, setAction] = useState('password')
  const [auth, setAuth] = useState(emptyAuth)
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const changingPassword = action === 'password'

  function select(next) {
    setAction(next)
    setAuth(emptyAuth)
    setNewPassword('')
    setConfirmation('')
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (changingPassword && newPassword !== confirmation) {
      setError('The new passwords do not match.')
      return
    }
    setBusy(true)
    try {
      if (changingPassword) await changeAdminPassword(newPassword, auth)
      else await revokeAdminAccess(auth)
      navigate('/admin/login', { replace: true, state: {
        securityNotice: changingPassword ? 'Password updated. Sign in with your new password and authenticator code.'
          : 'Admin access revoked. Sign in again to continue.',
      } })
      sessionExpired()
    } catch (err) {
      if (err.response?.status === 401) sessionExpired()
      else setError(err.response?.data?.message || 'Could not update admin security.')
    } finally {
      setAuth(emptyAuth)
      setBusy(false)
    }
  }

  return (
    <section className="table-card admin-inset admin-payment-settings">
      <h2>Admin security</h2>
      {admin.trustedDeviceUntil && <p>This browser is trusted until {new Date(admin.trustedDeviceUntil).toLocaleString()}.</p>}
      <div className="admin-booking-actions">
        <button type="button" className="modal-btn btn-secondary" disabled={busy} aria-pressed={changingPassword} onClick={() => select('password')}>Change password</button>
        <button type="button" className="modal-btn btn-secondary" disabled={busy} aria-pressed={!changingPassword} onClick={() => select('revoke')}>Revoke admin access</button>
      </div>
      {error && <p role="alert" className="admin-error">{error}</p>}
      <form onSubmit={submit}>
        <p>{changingPassword ? 'Choose a unique password of at least 12 characters. A long passphrase is fine.'
          : 'This signs you out and forgets the trusted browser.'}</p>
        {changingPassword && <>
          <label>New password<input type="password" minLength={12} autoComplete="new-password" required
            value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
          <label>Confirm new password<input type="password" autoComplete="new-password" required
            value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>
        </>}
        <AdminVerificationFields auth={auth} setAuth={setAuth} twoFactorEnabled={admin.twoFactorEnabled} />
        <button className="modal-btn btn-primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : changingPassword ? 'Save new password' : 'Sign out and forget trusted browser'}
        </button>
      </form>
    </section>
  )
}
