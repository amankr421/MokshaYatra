import React, { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { TravelCalendar } from './BookingValidation'

it('reveals the availability calendar from the date field and closes it after selection or dismissal', async () => {
  const user = userEvent.setup()
  const check = {
    data: { month: '2026-12-01', earliest: '2026-12-10', latest: '2027-12-01', availableDates: ['2026-12-10'] },
    setMonth: vi.fn(),
  }
  function BookingForm() {
    const [date, setDate] = useState('')
    return <form><TravelCalendar label="Travel date" date={date} onDate={setDate} check={check} /><button type="button">Outside</button></form>
  }
  render(<BookingForm />)
  const trigger = screen.getByRole('button', { name: /Travel date/ })
  const panel = () => screen.queryByRole('group', { name: 'Availability calendar' })
  expect(panel()).not.toBeInTheDocument()

  await user.click(trigger)
  expect(trigger).toHaveAttribute('aria-expanded', 'true')
  expect(within(panel()).getByRole('button', { name: '09 Dec 2026, unavailable' })).toBeDisabled()
  await user.click(within(panel()).getByRole('button', { name: /10 Dec 2026, available/ }))
  expect(panel()).not.toBeInTheDocument()
  expect(trigger).toHaveAccessibleName('Travel date 10 Dec 2026')
  expect(trigger).toHaveFocus()

  await user.click(trigger)
  await user.keyboard('{Escape}')
  expect(panel()).not.toBeInTheDocument()

  await user.click(trigger)
  await user.click(screen.getByRole('button', { name: 'Outside' }))
  expect(panel()).not.toBeInTheDocument()
})
