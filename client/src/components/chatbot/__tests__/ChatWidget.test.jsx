import React from 'react'
import { MemoryRouter } from 'react-router-dom'
import { render as testingRender, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, test, expect, vi, beforeEach } from 'vitest'
import ChatWidget from '../ChatWidget'

const mockSendChatMessage = vi.fn()
let customer
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ currentUser: customer, loading: false }),
}))
vi.mock('../../../services/api', () => ({ default: { get: () => Promise.reject(new Error('Use catalog fixture')) } }))

const inRouter = (element) => <MemoryRouter>{element}</MemoryRouter>
const render = (element) => testingRender(inRouter(element))
const open = () => userEvent.click(screen.getByRole('button', { name: 'Ask Moksha AI' }))
const composer = () => screen.getByRole('textbox', { name: 'Message Moksha AI' })
const send = (text) => userEvent.type(composer(), text + '{Enter}')
vi.mock('../../../services/aiService', () => ({
  sendChatMessage: (...args) => mockSendChatMessage(...args),
}))

describe('ChatWidget', () => {
  beforeEach(() => {
    mockSendChatMessage.mockReset()
    customer = null
    localStorage.clear()
    sessionStorage.clear()
  })

  test('keeps the package guide available with Cloudflare AI enabled', async () => {
    const user = userEvent.setup()
    render(<ChatWidget liveEnabled localPackageGuide />)
    await user.click(screen.getByRole('button', { name: /Ask Moksha AI/i }))
    await user.click(screen.getByRole('button', { name: /Find My Package/ }))
    expect(screen.getByText(/How many people are travelling/i)).toBeInTheDocument()
    expect(mockSendChatMessage).not.toHaveBeenCalled()
  })

  test('answers booking FAQs without calling the live AI service', async () => {
    render(<ChatWidget liveEnabled={false} />)
    await userEvent.click(screen.getByRole('button', { name: /Ask Moksha AI/i }))
    await userEvent.type(composer(), 'How do I book?')
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(screen.getByText(/See the Packages section for Silver/i)).toBeInTheDocument()
    expect(mockSendChatMessage).not.toHaveBeenCalled()
  })

  test('suggests a package within the full group budget and passes the traveller count to booking', async () => {
    const book = vi.fn()
    const user = userEvent.setup()
    render(<ChatWidget liveEnabled={false} prices={{ Silver: 11000, Gold: 16000, Platinum: 26000 }} onBookPackage={book} />)
    await user.click(screen.getByRole('button', { name: /Ask Moksha AI/i }))
    await user.click(screen.getByRole('button', { name: /Find My Package/ }))
    expect(screen.getByText(/how many people/i)).toBeInTheDocument()
    const input = composer()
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
    await user.click(screen.getByRole('button', { name: /Ask Moksha AI/i }))
    const input = composer()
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

    await userEvent.click(screen.getByRole('button', { name: /Ask Moksha AI/i }))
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
    await userEvent.click(screen.getByRole('button', { name: /Ask Moksha AI/i }))

    const input = composer()
    await userEvent.type(input, 'Pind Daan kya hai?')
    await userEvent.click(screen.getByRole('button', { name: 'Send message' })) // send button (icon-only)

    expect(screen.getByText('Pind Daan kya hai?')).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText(/Pind Daan is an ancestral ritual/)).toBeInTheDocument()
    })
    expect(screen.getByText(/Knowledge Base/)).toBeInTheDocument()
    expect(mockSendChatMessage).toHaveBeenCalledWith('Pind Daan kya hai?', [], null, expect.any(AbortSignal))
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
    await userEvent.click(screen.getByRole('button', { name: /Ask Moksha AI/i }))
    await userEvent.type(composer(), '500')
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))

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
    await userEvent.click(screen.getByRole('button', { name: /Ask Moksha AI/i }))
    await userEvent.type(composer(), 'test message')
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))

    await waitFor(() => {
      expect(screen.getByText(/temporarily unavailable/i)).toBeInTheDocument()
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
    await userEvent.click(screen.getByRole('button', { name: /Ask Moksha AI/i }))
    await userEvent.type(composer(), 'hello')
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))
    await waitFor(() => expect(screen.getByText('Some answer')).toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: 'New Chat' }))

    expect(screen.queryByText('Some answer')).not.toBeInTheDocument()
    expect(screen.queryByText('hello')).not.toBeInTheDocument()
    expect(screen.getByText(/Namaste/i)).toBeInTheDocument()
  })

  test('keeps a draft and a pending answer through maximize, minimize, close and reopen', async () => {
    let finish
    mockSendChatMessage.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    render(<ChatWidget />)
    await open()
    await send('Explain the sacred tradition')
    await userEvent.type(composer(), 'A question for later')
    await userEvent.click(screen.getByRole('button', { name: 'Maximize' }))
    expect(screen.getByRole('dialog', { name: 'MokshaYatra AI' })).toBeInTheDocument()
    expect(screen.getByText(/Preparing your answer/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Minimize' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close chat' }))
    finish({ answer: 'An answer about the tradition' })
    await open()
    expect(await screen.findByText('An answer about the tradition')).toBeInTheDocument()
    expect(composer()).toHaveValue('A question for later')
  })

  test('replaces a regenerated or retried answer without duplicating the question', async () => {
    mockSendChatMessage.mockResolvedValueOnce({ answer: 'First answer' }).mockResolvedValueOnce({ answer: 'Second answer' })
    render(<ChatWidget />)
    await open()
    await send('Explain this tradition')
    await userEvent.click(await screen.findByRole('button', { name: 'Regenerate response' }))
    expect(await screen.findByText('Second answer')).toBeInTheDocument()
    expect(screen.queryByText('First answer')).not.toBeInTheDocument()
    expect(screen.getAllByText('Explain this tradition')).toHaveLength(1)
    expect(mockSendChatMessage.mock.calls.map(([question, history]) => [question, history]))
      .toEqual([['Explain this tradition', []], ['Explain this tradition', []]])
  })

  test('renames, resumes and deletes its own history and isolates different accounts and guest', async () => {
    customer = { id: 'first', firstName: 'Aman', lastName: 'Kumar' }
    mockSendChatMessage.mockResolvedValue({ answer: 'Private answer' })
    const view = render(<ChatWidget />)
    await open()
    expect(screen.getByText(/Namaste, Aman/)).toBeInTheDocument()
    await send('My private question')
    await screen.findByText('Private answer')
    await userEvent.click(screen.getByRole('button', { name: 'Show chat history' }))
    await userEvent.click(screen.getByRole('button', { name: 'Rename My private question' }))
    await userEvent.clear(screen.getByRole('textbox', { name: 'Conversation title' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Conversation title' }), 'Gaya notes{Enter}')
    expect(screen.getByRole('button', { name: 'Gaya notes' })).toHaveAttribute('aria-current', 'true')
    customer = { id: 'second', firstName: 'Other' }
    view.rerender(inRouter(<ChatWidget />))
    await open()
    expect(screen.getByText(/Namaste, Other/)).toBeInTheDocument()
    expect(screen.queryByText('Private answer')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show chat history' }))
    expect(screen.queryByRole('button', { name: 'Gaya notes' })).not.toBeInTheDocument()
    customer = null
    view.rerender(inRouter(<ChatWidget />))
    await open()
    expect(screen.queryByText('Private answer')).not.toBeInTheDocument()
    customer = { id: 'first', firstName: 'Aman' }
    view.rerender(inRouter(<ChatWidget />))
    await open()
    expect(screen.getByText('Private answer')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show chat history' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete Gaya notes' }))
    await userEvent.click(within(screen.getByRole('group', { name: 'Confirm deletion' })).getByRole('button', { name: 'Delete' }))
    expect(screen.queryByRole('button', { name: 'Gaya notes' })).not.toBeInTheDocument()
    expect(localStorage.getItem('mokshayatra.ai.conversations.v1.customer.first')).toBeNull()
  })

  test('copies responses, saves feedback locally and sends contextual follow-ups', async () => {
    const user = userEvent.setup()
    mockSendChatMessage.mockResolvedValueOnce({ answer: 'Speak to your family priest.' }).mockResolvedValueOnce({ answer: 'Confirm the list together.' })
    render(<ChatWidget />)
    await user.click(screen.getByRole('button', { name: 'Ask Moksha AI' }))
    await send('Explain Pind Daan.')
    await user.click(await screen.findByRole('button', { name: 'Copy response' }))
    expect(await navigator.clipboard.readText()).toBe('Speak to your family priest.')
    await user.click(screen.getByRole('button', { name: 'Mark response helpful' }))
    expect(screen.getByRole('button', { name: 'Mark response helpful' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: /What should I bring/ }))
    expect(await screen.findByText('Confirm the list together.')).toBeInTheDocument()
    expect(mockSendChatMessage.mock.calls[1][1]).toEqual([
      { role: 'user', content: 'Explain Pind Daan.' },
      { role: 'assistant', content: 'Speak to your family priest.' },
    ])
  })
})
