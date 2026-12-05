import React from 'react'

export default function AdminVerificationFields({ auth, setAuth, twoFactorEnabled }) {
  return (
    <fieldset className="admin-verification">
      <legend>Verify your identity</legend>
      <label>Current password
        <input type="password" autoComplete="current-password" required value={auth.password}
          onChange={(event) => setAuth({ ...auth, password: event.target.value })} />
      </label>
      {twoFactorEnabled && <label>Fresh authenticator code
        <input type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required
          value={auth.code} onChange={(event) => setAuth({ ...auth, code: event.target.value })} />
      </label>}
    </fieldset>
  )
}
