import React, { useEffect, useState } from 'react'
import { fetchPaymentSettings, savePaymentSettings } from '../../services/api'
import AdminVerificationFields from './AdminVerificationFields'

const FIELDS = [
  ['accountName', 'Beneficiary name'],
  ['upiId', 'UPI ID'],
  ['bankName', 'Bank name'],
  ['accountNumber', 'Account number'],
  ['ifsc', 'IFSC'],
]

const emptyAuth = { password: '', code: '' }

export default function PaymentSettingsPanel({ sessionExpired, twoFactorEnabled }) {
  const [settings, setSettings] = useState(null)
  const [auth, setAuth] = useState(emptyAuth)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetchPaymentSettings(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setSettings(data)
    }).catch((err) => {
      if (controller.signal.aborted) return
      if (err.response?.status === 401) sessionExpired()
      else setError('Could not load payment settings.')
    })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function set(field, value) {
    setSaved(false)
    setSettings((previous) => ({ ...previous, [field]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setSaved(false)
    setError('')
    try {
      const { data } = await savePaymentSettings(settings, auth)
      setSettings(data)
      setSaved(true)
    } catch (err) {
      if (err.response?.status === 401) sessionExpired()
      else setError(err.response?.data?.message || 'Could not save payment settings.')
    } finally {
      setAuth(emptyAuth)
      setBusy(false)
    }
  }

  return (
    <section className="table-card admin-inset admin-payment-settings">
      <h2>Payment methods</h2>
      {error && <p role="alert" className="admin-error">{error}</p>}
      {saved && <p role="status">Payment settings saved.</p>}
      {!settings && !error && <p role="status">Loading payment settings…</p>}
      {settings && (
        <form onSubmit={submit}>
          <label>Checkout mode
            <select value={settings.mode} onChange={(event) => set('mode', event.target.value)}>
              <option value="demo">Demo · sample details</option>
              <option value="live">Live · accept transfers</option>
              <option value="disabled">Disabled</option>
            </select>
          </label>
          <p>{settings.mode === 'demo' ? 'Customers see a non-payable sample QR and fictional bank details. Demo bookings and receipts are marked.'
            : 'Verify the receiving account and UPI ID before enabling live payments.'}</p>
          {FIELDS.map(([field, label]) => <label key={field}>{label}<input value={settings[field] || ''} inputMode={field === 'accountNumber' ? 'numeric' : 'text'}
            onChange={(event) => set(field, event.target.value)} autoComplete="off" maxLength={120} /></label>)}
          <AdminVerificationFields auth={auth} setAuth={setAuth} twoFactorEnabled={twoFactorEnabled} />
          <button type="submit" className="modal-btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save payment settings'}</button>
        </form>
      )}
    </section>
  )
}
