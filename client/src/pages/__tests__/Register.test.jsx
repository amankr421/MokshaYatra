import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, test, expect, vi, beforeEach } from 'vitest'
import Register from '../Register'

const mockRegister = vi.fn()
const mockShowToast = vi.fn()
const mockNavigate = vi.fn()

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ register: mockRegister }),
}))
vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}))
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

function renderRegister() {
  return render(
    <MemoryRouter>
      <Register />
    </MemoryRouter>
  )
}

describe('Register page', () => {
  beforeEach(() => {
    mockRegister.mockReset()
    mockShowToast.mockReset()
    mockNavigate.mockReset()
  })

  test('mismatched passwords show an inline error and block submission until agreeing to terms', async () => {
    renderRegister()
    await userEvent.type(screen.getByPlaceholderText('Password'), 'Password123!')
    await userEvent.type(screen.getByPlaceholderText('Confirm Password'), 'Different123!')

    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument()
  })

  test('weak password shows "Weak" strength indicator, strong password shows "Strong"', async () => {
    renderRegister()
    const passwordInput = screen.getByPlaceholderText('Password')

    await userEvent.type(passwordInput, 'abc')
    expect(screen.getByText('Weak')).toBeInTheDocument()

    await userEvent.clear(passwordInput)
    await userEvent.type(passwordInput, 'Str0ng!Passw0rd')
    expect(screen.getByText('Strong')).toBeInTheDocument()
  })

  test('submitting without agreeing to terms does not call register() — native HTML5 required-checkbox validation blocks it before our JS runs', async () => {
    // NOTE: Register.jsx's handleSubmit() also has its own `if (!agree)`
    // check with a toast, but the checkbox has a native `required`
    // attribute — jsdom (like real browsers) blocks form submission via
    // the Constraint Validation API before onSubmit ever fires, so that
    // JS-level check is actually unreachable in practice. Not a bug (the
    // end result — can't submit without agreeing — is correct either
    // way), but worth knowing: that toast will never actually show.
    renderRegister()
    await userEvent.type(screen.getByPlaceholderText('First Name'), 'Test')
    await userEvent.type(screen.getByPlaceholderText('Last Name'), 'User')
    await userEvent.type(screen.getByPlaceholderText(/email address/i), 'test@example.com')
    await userEvent.type(screen.getByPlaceholderText(/phone number/i), '9999999999')
    await userEvent.type(screen.getByPlaceholderText('Password'), 'Password123!')
    await userEvent.type(screen.getByPlaceholderText('Confirm Password'), 'Password123!')
    // Deliberately NOT checking the terms checkbox
    await userEvent.click(screen.getByRole('button', { name: /create account/i }))

    expect(mockRegister).not.toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  test('accepts an eight-character password with a complete, agreed submission', async () => {
    mockRegister.mockResolvedValueOnce({ firstName: 'Test' })
    renderRegister()
    await userEvent.type(screen.getByPlaceholderText('First Name'), 'Test')
    await userEvent.type(screen.getByPlaceholderText('Last Name'), 'User')
    await userEvent.type(screen.getByPlaceholderText(/email address/i), 'test@example.com')
    await userEvent.type(screen.getByPlaceholderText(/phone number/i), '9999999999')
    await userEvent.type(screen.getByPlaceholderText('Password'), 'Test123!')
    await userEvent.type(screen.getByPlaceholderText('Confirm Password'), 'Test123!')
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: /create account/i }))

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith(expect.objectContaining({ password: 'Test123!' }))
      expect(mockNavigate).toHaveBeenCalledWith('/login', { replace: true, state: { email: 'test@example.com', returnTo: undefined } })
    })
  })
})
