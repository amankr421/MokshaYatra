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
    expect(screen.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/login')
    const menu = openMenu()
    expect(menu.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/login')
    expect(menu.getByRole('link', { name: 'Create an Account' })).toHaveAttribute('href', '/register')
  })

  test('shows the user\'s name and dashboard link when logged in', () => {
    mockUseAuth.mockReturnValue({
      currentUser: { firstName: 'Ravi', lastName: 'Kumar', email: 'ravi@test.com' },
      logout: mockLogout,
    })
    renderNavbar()
    expect(screen.getByRole('link', { name: 'My Dashboard' })).toHaveAttribute('href', '/dashboard')
    const menu = openMenu()
    expect(menu.getByText('Ravi Kumar')).toBeInTheDocument()
    expect(menu.queryByRole('link', { name: 'Sign In' })).not.toBeInTheDocument()
    expect(menu.getByRole('link', { name: 'My Dashboard' })).toHaveAttribute('href', '/dashboard')
    expect(menu.getByRole('button', { name: 'Sign Out' })).toBeInTheDocument()
    for (const [label, href] of [
      ['My Trips', '/dashboard?view=trips'], ['Payments & Receipts', '/dashboard?view=payments'],
      ['Requests & Quotations', '/dashboard?view=requests'], ['Notifications', '/dashboard/notifications'],
      ['Help & Support', '/dashboard?view=support'], ['My Profile', '/dashboard?view=profile'],
    ]) expect(menu.getByRole('link', { name: label })).toHaveAttribute('href', href)
  })

  test('renders all main nav links', () => {
    mockUseAuth.mockReturnValue({ currentUser: null, logout: mockLogout })
    renderNavbar()
    const menu = openMenu()
    fireEvent.click(menu.getByText('More from MokshaYatra'))
    ;['Home', 'About Us', 'Pind Daan packages', 'Pind Daan & Rituals', 'Explore Destinations', 'Travel Packages', 'History', 'Notable visitors', 'Gallery', 'Testimonials', 'Frequently Asked Questions', 'Contact Us', 'Location & directions', 'Privacy Policy', 'Terms & Conditions', 'Cancellation & Refund Policy', 'Photo Licenses'].forEach((label) => {
      expect(menu.getByRole('link', { name: label })).toBeInTheDocument()
    })
  })
})
