import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { TourismInbox } from './TourismAdmin'

vi.mock('./api', () => ({
  tourInbox: vi.fn().mockResolvedValue({ data: [], total: 0, page: 1, limit: 12, stats: { newEnquiries: 0, quotations: 0, accepted: 0, linkedBookings: 0 } }),
}))
vi.mock('../services/api', () => ({ default: { get: vi.fn().mockResolvedValue({ data: { destinations: [], packages: [] } }) } }))

test('opens the Tourism Enquiries inbox and loads the results', async () => {
  render(<TourismInbox sessionExpired={vi.fn()} onOpenBooking={vi.fn()} />)
  expect(await screen.findByText('No tourism enquiries match these filters.')).toBeInTheDocument()
  expect(screen.getByLabelText('Enquiry stage')).toHaveValue('')
  expect(screen.getByText('New enquiries')).toBeInTheDocument()
})
