import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { getAvailability, saveAvailability } from './api'
import { AvailabilityCalendar } from './TourismCheckoutAdmin'

vi.mock('./api', () => ({ getAvailability: vi.fn(), saveAvailability: vi.fn() }))

it('prefills bulk capacity with 30 and saves only reviewed fields after confirmation', async () => {
  const user = userEvent.setup()
  const calendar = {
    capacities: [{ resource: 'bookings', capacity: 8 }],
    resources: [['bookings', 'Maximum bookings'], ['sedan', 'AC sedans'], ['guide-hindi', 'Hindi-speaking local guide'], ['hotel-budget', 'Budget hotel']],
    latestDay: '2099-12-31',
    maxRangeEnd: '2099-12-31',
  }
  getAvailability.mockResolvedValue(calendar)
  saveAvailability.mockResolvedValue(calendar)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  try {
    render(<AvailabilityCalendar run={(operation) => operation()} busy={false} />)
    const bookings = await screen.findByRole('spinbutton', { name: /Maximum bookings/ })
    expect(bookings).toHaveValue(8)
    await user.click(screen.getByRole('checkbox', { name: 'Apply to a date range' }))
    expect(screen.getAllByRole('spinbutton').every((input) => input.valueAsNumber === 30)).toBe(true)
    expect(saveAvailability).not.toHaveBeenCalled()

    const sedan = screen.getByRole('spinbutton', { name: 'AC sedans' })
    const guide = screen.getByRole('spinbutton', { name: 'Hindi-speaking local guide' })
    const hotel = screen.getByRole('spinbutton', { name: 'Budget hotel' })
    await user.clear(sedan)
    await user.type(sedan, '25')
    await user.clear(guide)
    await user.type(guide, '0')
    await user.clear(hotel)
    const save = screen.getByRole('button', { name: 'Save availability for date range' })
    await user.click(save)
    expect(saveAvailability).not.toHaveBeenCalled()
    await user.click(save)
    const date = screen.getByLabelText('Start date').value
    await waitFor(() => expect(saveAvailability).toHaveBeenCalledWith(date, { bookings: 30, sedan: 25, 'guide-hindi': 0 }, date))
  } finally {
    confirm.mockRestore()
  }
})
