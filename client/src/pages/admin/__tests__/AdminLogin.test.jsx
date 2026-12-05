import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, test, expect, vi, beforeEach } from 'vitest'
import AdminLogin from '../AdminLogin'

const mockLogin = vi.fn()
const mockNavigate = vi.fn()

vi.mock('../../../context/AdminAuthContext', () => ({
  useAdminAuth: () => ({ login: mockLogin }),
}))
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

function renderAdminLogin() {
  return render(
    <MemoryRouter>
      <AdminLogin />
    </MemoryRouter>
  )
}

describe('AdminLogin page', () => {
  beforeEach(() => {
    mockLogin.mockReset()
    mockNavigate.mockReset()
  })

  test('successful login navigates to /admin/dashboard', async () => {
    mockLogin.mockResolvedValueOnce({ name: 'Admin', email: 'admin@test.com' })
    renderAdminLogin()

    await userEvent.type(screen.getByLabelText(/email address/i), 'admin@test.com')
    await userEvent.type(screen.getByLabelText(/^password$/i), 'password')
    await userEvent.click(screen.getByRole('button', { name: /login/i }))

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({ email: 'admin@test.com', password: 'password', rememberMe: false, trustDevice: false })
      expect(mockNavigate).toHaveBeenCalledWith('/admin/dashboard')
    })
  })

  test('failed login shows the real backend error message inline, does not navigate', async () => {
    mockLogin.mockRejectedValueOnce({ response: { data: { message: 'Invalid email or password.' } } })
    renderAdminLogin()

    await userEvent.type(screen.getByLabelText(/email address/i), 'wrong@test.com')
    await userEvent.type(screen.getByLabelText(/^password$/i), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: /login/i }))

    await waitFor(() => {
      expect(screen.getByText('Invalid email or password.')).toBeInTheDocument()
    })
    expect(mockNavigate).not.toHaveBeenCalled()
  })
})
