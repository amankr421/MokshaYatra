import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { describe, test, expect, vi } from 'vitest'
import ProtectedRoute from '../ProtectedRoute'

const mockUseAuth = vi.fn()
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}))

function renderWithRoute(initialAuthState) {
  mockUseAuth.mockReturnValue(initialAuthState)
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/login" element={<div>Login Page</div>} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <div>Secret Dashboard Content</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  )
}

describe('ProtectedRoute', () => {
  test('shows a loading state while the initial auth check is in flight', () => {
    renderWithRoute({ currentUser: null, loading: true })
    expect(screen.getByText(/loading/i)).toBeInTheDocument()
  })

  test('redirects to /login when not authenticated', () => {
    renderWithRoute({ currentUser: null, loading: false })
    expect(screen.getByText('Login Page')).toBeInTheDocument()
    expect(screen.queryByText('Secret Dashboard Content')).not.toBeInTheDocument()
  })

  test('renders children when authenticated', () => {
    renderWithRoute({ currentUser: { firstName: 'Test' }, loading: false })
    expect(screen.getByText('Secret Dashboard Content')).toBeInTheDocument()
  })
})
