import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, test, expect, vi, beforeEach } from 'vitest'
import ChatWidget from '../ChatWidget'

const mockSendChatMessage = vi.fn()
vi.mock('../../../services/aiService', () => ({
  sendChatMessage: (...args) => mockSendChatMessage(...args),
}))

describe('ChatWidget', () => {
  beforeEach(() => {
    mockSendChatMessage.mockReset()
  })

  test('keeps the package guide available with Cloudflare AI enabled', async () => {
    const user = userEvent.setup()
    render(<ChatWidget liveEnabled localPackageGuide />)
    await user.click(screen.getByRole('button', { name: /MokshaYatra AI/i }))
    await user.click(screen.getByRole('button', { name: /Suggest me the best package/i }))
    expect(screen.getByText(/How many people are travelling/i)).toBeInTheDocument()
    expect(mockSendChatMessage).not.toHaveBeenCalled()
  })

  test('answers booking FAQs without calling the live AI service', async () => {
    render(<ChatWidget liveEnabled={false} />)
    await userEvent.click(screen.getByRole('button', { name: /mokshayatra ai chat/i }))
    await userEvent.type(screen.getByPlaceholderText(/ask about rituals/i), 'How do I book?')
    await userEvent.click(screen.getByRole('button', { name: '' }))
    expect(screen.getByText(/See the Packages section for Silver/i)).toBeInTheDocument()
    expect(mockSendChatMessage).not.toHaveBeenCalled()
  })

  test('suggests a package within the full group budget and passes the traveller count to booking', async () => {
    const book = vi.fn()
    const user = userEvent.setup()
    render(<ChatWidget liveEnabled={false} prices={{ Silver: 11000, Gold: 16000, Platinum: 26000 }} onBookPackage={book} />)
    await user.click(screen.getByRole('button', { name: /mokshayatra ai chat/i }))
    await user.click(screen.getByRole('button', { name: 'Suggest me the best package' }))
    expect(screen.getByText(/how many people/i)).toBeInTheDocument()
    const input = screen.getByPlaceholderText(/ask about rituals/i)
    await user.type(input, '3 people{Enter}')
    await user.type(input, '50k{Enter}')
    await user.click(screen.getByRole('button', { name: 'Premium' }))
    expect(screen.getByText('₹48,000 for 3 travellers')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Request Gold' }))
    expect(book).toHaveBeenCalledWith('Gold', 3)
    expect(mockSendChatMessage).not.toHaveBeenCalled()
  })

  test('recognizes a typed recommendation request and reports when no package fits', async () => {
    const user = userEvent.setup()
    render(<ChatWidget liveEnabled={false} />)
    await user.click(screen.getByRole('button', { name: /mokshayatra ai chat/i }))
    const input = screen.getByPlaceholderText(/ask about rituals/i)
    await user.type(input, 'kaunsa package mere liye?{Enter}')
    expect(screen.getByText(/how many people/i)).toBeInTheDocument()
    await user.type(input, '2{Enter}')
    await user.type(input, '15000{Enter}')
    await user.click(screen.getByRole('button', { name: 'Budget' }))
    expect(screen.getByText(/lowest listed total for 2 traveller\(s\) is ₹20,000/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /request silver/i })).not.toBeInTheDocument()
  })

  test('panel is closed by default, opens on FAB click, shows welcome message', async () => {
    render(<ChatWidget />)
    expect(screen.queryByText(/Namaste/i)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /mokshayatra ai chat/i }))
    expect(screen.getByText(/Namaste/i)).toBeInTheDocument()
  })

  test('sending a message shows the user bubble, then the assistant reply with sources', async () => {
    mockSendChatMessage.mockResolvedValueOnce({
      answer: 'Pind Daan is an ancestral ritual...',
      sources: [{ category: 'Ritual Knowledge', source_type: 'knowledge_base', score: 0.82 }],
      confidence: 0.82,
      intent: 'information',
      conversation_state: { mode: 'idle', slots: {} },
      recommendation: null,
    })

    render(<ChatWidget />)
    await userEvent.click(screen.getByRole('button', { name: /mokshayatra ai chat/i }))

    const input = screen.getByPlaceholderText(/ask about rituals/i)
    await userEvent.type(input, 'Pind Daan kya hai?')
    await userEvent.click(screen.getByRole('button', { name: '' })) // send button (icon-only)

    expect(screen.getByText('Pind Daan kya hai?')).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText(/Pind Daan is an ancestral ritual/)).toBeInTheDocument()
    })
    expect(screen.getByText(/Knowledge Base/)).toBeInTheDocument()
    expect(mockSendChatMessage).toHaveBeenCalledWith('Pind Daan kya hai?', [], null)
  })

  test('renders a RecommendationCard when the response includes one', async () => {
    mockSendChatMessage.mockResolvedValueOnce({
      answer: 'Based on your budget, **Gold** appears to be the best fit.',
      sources: [],
      confidence: 0.87,
      intent: 'recommendation_complete',
      conversation_state: { mode: 'idle', slots: {} },
      recommendation: {
        recommended_package: 'Gold',
        probabilities: { Silver: 0.05, Gold: 0.87, Platinum: 0.08 },
        confidence: 0.87,
      },
    })

    render(<ChatWidget />)
    await userEvent.click(screen.getByRole('button', { name: /mokshayatra ai chat/i }))
    await userEvent.type(screen.getByPlaceholderText(/ask about rituals/i), '500')
    await userEvent.click(screen.getByRole('button', { name: '' }))

    await waitFor(() => {
      expect(screen.getAllByText('Gold').length).toBeGreaterThan(0)
    })
    expect(document.querySelector('.chat-recommendation-badge').textContent).toBe('Gold')
    expect(document.querySelector('.chat-recommendation-confidence').textContent).toMatch(/87%\s*match/)
    // Bold markdown should render as <strong>, not literal asterisks
    expect(document.querySelector('.chat-bubble strong').textContent).toBe('Gold')
  })

  test('a failed request shows an error bubble with a working retry button', async () => {
    mockSendChatMessage.mockRejectedValueOnce({ response: { status: 503 } })
    render(<ChatWidget />)
    await userEvent.click(screen.getByRole('button', { name: /mokshayatra ai chat/i }))
    await userEvent.type(screen.getByPlaceholderText(/ask about rituals/i), 'test message')
    await userEvent.click(screen.getByRole('button', { name: '' }))

    await waitFor(() => {
      expect(screen.getByText(/isn't available right now/i)).toBeInTheDocument()
    })

    mockSendChatMessage.mockResolvedValueOnce({
      answer: 'Recovered!', sources: [], confidence: 1, intent: 'information',
      conversation_state: { mode: 'idle', slots: {} }, recommendation: null,
    })
    await userEvent.click(screen.getByRole('button', { name: /retry/i }))

    await waitFor(() => {
      expect(screen.getByText('Recovered!')).toBeInTheDocument()
    })
    expect(mockSendChatMessage).toHaveBeenCalledTimes(2)
  })

  test('clear conversation button resets to just the welcome message', async () => {
    mockSendChatMessage.mockResolvedValueOnce({
      answer: 'Some answer', sources: [], confidence: 1, intent: 'information',
      conversation_state: { mode: 'idle', slots: {} }, recommendation: null,
    })
    render(<ChatWidget />)
    await userEvent.click(screen.getByRole('button', { name: /mokshayatra ai chat/i }))
    await userEvent.type(screen.getByPlaceholderText(/ask about rituals/i), 'hello')
    await userEvent.click(screen.getByRole('button', { name: '' }))
    await waitFor(() => expect(screen.getByText('Some answer')).toBeInTheDocument())

    await userEvent.click(screen.getByTitle(/clear conversation/i))

    expect(screen.queryByText('Some answer')).not.toBeInTheDocument()
    expect(screen.queryByText('hello')).not.toBeInTheDocument()
    expect(screen.getByText(/Namaste/i)).toBeInTheDocument()
  })
})
