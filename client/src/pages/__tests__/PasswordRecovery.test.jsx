import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import { ForgotPassword, ResetPassword } from '../PasswordRecovery'
import { requestPasswordReset, resetCustomerPassword } from '../../services/api'
import { useAuth } from '../../context/AuthContext'

vi.mock('../../services/api', () => ({ requestPasswordReset: vi.fn(), resetCustomerPassword: vi.fn() }))
vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }))

const token = 'a'.repeat(43)
const password = 'A unique passphrase'
const logout = vi.fn()

function LocationProbe() {
  const { hash } = useLocation()
  return <div data-testid="location">{hash}</div>
}

function show(path) {
  render(<MemoryRouter initialEntries={[path]}><LocationProbe /><Routes>
    <Route path="/forgot-password" element={<ForgotPassword />} />
    <Route path="/reset-password" element={<ResetPassword />} />
  </Routes></MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  useAuth.mockReturnValue({ logout })
})

test('requests a reset and shows the generic response', async () => {
  requestPasswordReset.mockResolvedValue({ message: 'If an account matches, you’ll receive a reset link.' })
  show('/forgot-password')
  fireEvent.change(screen.getByRole('textbox', { name: 'Email address' }), { target: { value: 'traveller@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Request reset link' }))
  expect(screen.getByRole('button', { name: 'Requesting…' })).toBeDisabled()
  expect(await screen.findByRole('status')).toHaveTextContent('If an account matches')
  expect(requestPasswordReset).toHaveBeenCalledWith('traveller@example.com')
})

test('shows an unavailable message when email recovery is not configured', async () => {
  requestPasswordReset.mockRejectedValue({ response: { data: { message: 'Password recovery email is currently unavailable.' } } })
  show('/forgot-password')
  fireEvent.change(screen.getByRole('textbox', { name: 'Email address' }), { target: { value: 'traveller@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Request reset link' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('currently unavailable')
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

test('clears the token fragment and validates confirmation before changing the password', async () => {
  resetCustomerPassword.mockResolvedValue({ success: true })
  show('/reset-password#token=' + token)
  expect(screen.getByTestId('location')).toBeEmptyDOMElement()
  const newPassword = screen.getByLabelText('New password', { selector: 'input' })
  fireEvent.click(screen.getByRole('button', { name: 'Show new password' }))
  expect(newPassword).toHaveAttribute('type', 'text')
  fireEvent.change(newPassword, { target: { value: password } })
  const confirmation = screen.getByLabelText('Confirm new password', { selector: 'input' })
  fireEvent.change(confirmation, { target: { value: 'Mismatched passphrase' } })
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
  expect(screen.getByRole('alert')).toHaveTextContent('The passwords do not match')
  expect(resetCustomerPassword).not.toHaveBeenCalled()
  fireEvent.change(confirmation, { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
  expect(await screen.findByRole('status')).toHaveTextContent('changed successfully')
  expect(resetCustomerPassword).toHaveBeenCalledWith(token, password)
  expect(logout).toHaveBeenCalledOnce()
  expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login')
})

test('offers a fresh link when the URL token is unavailable', () => {
  show('/reset-password')
  expect(screen.getByRole('alert')).toHaveTextContent('missing or invalid')
  expect(screen.getByRole('link', { name: 'Request a new reset link' })).toHaveAttribute('href', '/forgot-password')
})
