import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import MyEnquiries from './MyEnquiries'
import { fetchMyEnquiries, replyToEnquiry } from '../../services/api'

vi.mock('../../services/api', () => ({
  fetchMyEnquiries: vi.fn(), replyToEnquiry: vi.fn(), submitEnquiry: vi.fn(),
}))

test('shows the admin reply and lets the customer follow up after resolution', async () => {
  const createdAt = '2026-12-06T07:00:00.000Z'
  const item = {
    _id: 'enquiry-1', message: 'Where is pickup?', createdAt, resolvedAt: createdAt,
    replies: [{ author: 'admin', message: 'Meet us at Gaya Junction.', createdAt }],
  }
  const inbox = (entry) => ({ data: [entry], page: 1, limit: 10, total: 1 })
  fetchMyEnquiries.mockResolvedValueOnce(inbox(item)).mockResolvedValueOnce(inbox({
    ...item, resolvedAt: undefined,
    replies: [...item.replies, { author: 'customer', message: 'Which gate?', createdAt }],
  }))
  replyToEnquiry.mockResolvedValueOnce({})

  const user = userEvent.setup()
  render(<MyEnquiries token="customer-token" onSessionExpired={vi.fn()} />)
  await user.click(await screen.findByText('Resolved'))
  expect(screen.getByText('Meet us at Gaya Junction.')).toBeVisible()
  await user.type(screen.getByLabelText('Ask a follow-up'), 'Which gate?')
  await user.click(screen.getByRole('button', { name: 'Send reply' }))
  expect(replyToEnquiry).toHaveBeenCalledWith('enquiry-1', 'Which gate?', 'customer-token')
  expect(await screen.findByText('Which gate?')).toBeVisible()
  await waitFor(() => expect(screen.getByLabelText('Ask a follow-up')).toHaveValue(''))
})
