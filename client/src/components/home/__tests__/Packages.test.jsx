import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, test, expect, vi } from 'vitest'
import Packages from '../Packages'

const mockStartBooking = vi.fn()
vi.mock('../../../context/BookingContext', () => ({
  useBooking: () => ({
    startBooking: mockStartBooking,
    config: { packages: { Silver: 10000, Gold: 15000, Platinum: 25000 } },
  }),
}))

describe('Packages section', () => {
  test('renders all three packages with correct prices', () => {
    render(<Packages />)
    expect(screen.getByText('Silver')).toBeInTheDocument()
    expect(screen.getByText('₹10,000')).toBeInTheDocument()
    expect(screen.getByText('Gold')).toBeInTheDocument()
    expect(screen.getByText('₹15,000')).toBeInTheDocument()
    expect(screen.getByText('Platinum')).toBeInTheDocument()
    expect(screen.getByText('₹25,000')).toBeInTheDocument()
  })

  test('clicking "Select Plan" on the Gold card calls startBooking("Gold")', async () => {
    render(<Packages />)
    const goldCard = screen.getByText('Gold').closest('.package-card')
    const selectBtn = goldCard.querySelector('.select-plan')
    await userEvent.click(selectBtn)
    expect(mockStartBooking).toHaveBeenCalledWith('Gold')
  })
})
