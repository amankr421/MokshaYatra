import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, test, expect, vi, beforeEach } from 'vitest'
import Login from '../Login'

const mockLogin = vi.fn()
const mockShowToast = vi.fn()
const mockNavigate = vi.fn()

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ login: mockLogin }),
}))
vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}))
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

function renderLogin() {
  return render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>
  )
}

describe('Login page', () => {
  beforeEach(() => {
    mockLogin.mockReset()
    mockShowToast.mockReset()
    mockNavigate.mockReset()
  })

  test('renders email and password fields', () => {
    renderLogin()
    expect(screen.getByPlaceholderText(/email address/i)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/password/i)).toBeInTheDocument()
  })

  test('successful login calls login() and navigates to /dashboard', async () => {
    mockLogin.mockResolvedValueOnce({ firstName: 'Test' })
    renderLogin()

    await userEvent.type(screen.getByPlaceholderText(/email address/i), 'test@example.com')
    await userEvent.type(screen.getByPlaceholderText('Password'), 'password123')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({ email: 'test@example.com', password: 'password123' })
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true })
    })
  })

  test('failed login shows an error toast and does NOT navigate', async () => {
    mockLogin.mockRejectedValueOnce({ response: { data: { message: 'Invalid email or password.' } } })
    renderLogin()

    await userEvent.type(screen.getByPlaceholderText(/email address/i), 'wrong@example.com')
    await userEvent.type(screen.getByPlaceholderText('Password'), 'wrongpass')
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }))

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith('Invalid email or password.', 'error')
    })
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  test('password visibility toggle switches input type', async () => {
    renderLogin()
    const passwordInput = screen.getByPlaceholderText('Password')
    expect(passwordInput).toHaveAttribute('type', 'password')

    const toggleBtn = document.querySelector('.toggle-password')
    await userEvent.click(toggleBtn)
    expect(passwordInput).toHaveAttribute('type', 'text')
  })
})
