import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, test, expect, vi } from 'vitest'
import Navbar from '../Navbar'

const mockUseAuth = vi.fn()
const mockLogout = vi.fn()
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}))
vi.mock('../../../context/BookingContext', () => ({
  useBooking: () => ({ openPlanSelection: vi.fn() }),
}))
vi.mock('../../../context/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}))

function renderNavbar() {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  }
  return render(
    <MemoryRouter>
      <Navbar />
    </MemoryRouter>
  )
}

function openMenu() {
  fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }))
  return within(screen.getByRole('dialog', { name: 'Menu' }))
}

describe('Navbar', () => {
  test('shows "Sign In" when logged out', () => {
    mockUseAuth.mockReturnValue({ currentUser: null, logout: mockLogout })
    renderNavbar()
    expect(screen.queryByRole('link', { name: 'Sign In' })).not.toBeInTheDocument()
    expect(openMenu().getByRole('link', { name: 'My Account · Sign In' })).toBeInTheDocument()
  })

  test('shows the user\'s name and dashboard link when logged in', () => {
    mockUseAuth.mockReturnValue({
      currentUser: { firstName: 'Ravi', lastName: 'Kumar', email: 'ravi@test.com' },
      logout: mockLogout,
    })
    renderNavbar()
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveTextContent('R')
    const menu = openMenu()
    expect(menu.getByText('Ravi Kumar')).toBeInTheDocument()
    expect(menu.queryByRole('link', { name: 'Sign In' })).not.toBeInTheDocument()
    expect(menu.getByRole('link', { name: 'My Account' })).toHaveAttribute('href', '/dashboard')
    expect(menu.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })

  test('renders all main nav links', () => {
    mockUseAuth.mockReturnValue({ currentUser: null, logout: mockLogout })
    renderNavbar()
    const menu = openMenu()
    fireEvent.click(menu.getByText('More from MokshaYatra'))
    ;['Home', 'About Us', 'Pind Daan packages', 'Pind Daan & Rituals', 'Explore Destinations', 'Travel Packages', 'History', 'Notable visitors', 'Gallery', 'Testimonials', 'FAQs', 'Contact Us'].forEach((label) => {
      expect(menu.getByRole('link', { name: label })).toBeInTheDocument()
    })
  })
})
