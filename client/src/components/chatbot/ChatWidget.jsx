import React, { useEffect, useRef, useState } from 'react'
import MessageBubble from './MessageBubble'
import { sendChatMessage } from '../../services/aiService'
import { displayPrices } from '../../utils/packagePrices'
import { guidePackage, PACKAGE_PREFERENCES, PACKAGE_PROMPT } from './packageGuide'
import { useTourismCatalog } from '../../tourism/catalog'
import { tourismAnswer } from '../../tourism/guide'
import '../../styles/chatbot.css'

const WELCOME_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content:
    "Namaste 🙏 Ask me about Pind Daan, rituals or Gaya Ji. You can also ask for a package suggestion. आप हिंदी में भी पूछ सकते हैं। Keep personal and payment details out of chat.",
}

let idCounter = 1
function nextId() {
  idCounter += 1
  return `msg-${idCounter}`
}

function faqAnswer(question) {
  const text = question.toLowerCase()
  if (/pind\s*daan|पिंड\s*दान/.test(text)) return 'Pind Daan is a Hindu ritual performed in remembrance of ancestors. The Rituals section explains the ceremony, and the MokshaYatra team can help with arrangements in Gaya Ji.'
  if (/book|package|price|cost|trip|बुकिंग|पैकेज|कीमत/.test(text)) return 'See the Packages section for Silver, Gold and Platinum, with prices and inclusions. Sign in, then select a package and enter your travel date and group size to book.'
  if (/payment|upi|utr|pay|भुगतान/.test(text)) return 'If manual UPI is available, your booking shows the payment instructions. Submit your transaction reference and amount for the team to verify the transfer.'
  if (/location|map|where|address|gaya|गया|कहाँ/.test(text)) return 'MokshaYatra is based in Gaya, Bihar. The Location section has a Google Map for Sita Kund.'
  return 'Ask me about Pind Daan, packages, booking, payments or the location. The Contact section can help with other questions.'
}

export default function ChatWidget({ liveEnabled = true, localPackageGuide = false, prices = displayPrices, onBookPackage }) {
  const [open, setOpen] = useState(false)
  const tourism = useTourismCatalog(open)
  const [messages, setMessages] = useState([WELCOME_MESSAGE])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [conversationState, setConversationState] = useState(null)
  const [packageState, setPackageState] = useState(null)
  const scrollRef = useRef(null)
  const usePackageGuide = localPackageGuide || !liveEnabled

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, loading, open])

  function buildHistory(msgs) {
    // Only role+content, and only real turns (skip the static welcome
    // message and any error placeholders) — matches what app.py expects.
    return msgs
      .filter((m) => m.id !== 'welcome' && !m.error)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }))
  }

  async function doSend(text) {
    const userMsg = { id: nextId(), role: 'user', content: text }
    const travel = !packageState && tourismAnswer(text, tourism)
    if (travel) {
      setMessages((previous) => [...previous, userMsg, { id: nextId(), role: 'assistant', ...travel }])
      return
    }
    const suggestion = usePackageGuide ? guidePackage(packageState, text, prices) : null
    if (!liveEnabled || suggestion) {
      setPackageState(suggestion?.state ?? null)
      const reply = {
        id: nextId(), role: 'assistant',
        content: suggestion?.content || faqAnswer(text),
        recommendation: suggestion?.recommendation,
      }
      setMessages((prev) => [...prev, userMsg, reply])
      return
    }
    setMessages((prev) => [...prev, userMsg])
    setLoading(true)

    try {
      const history = buildHistory(messages)
      const data = await sendChatMessage(text, history, conversationState)
      setConversationState(data.conversation_state)
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: 'assistant',
          content: data.answer,
          sources: data.sources,
          recommendation: data.recommendation,
        },
      ])
    } catch (err) {
      const errorId = nextId()
      setMessages((prev) => [
        ...prev,
        {
          id: errorId,
          role: 'assistant',
          content:
            err.response?.status === 503 || err.response?.status === 429 || localPackageGuide
              ? `The live AI assistant isn't available right now. ${faqAnswer(text)}`
              : "Sorry, something went wrong reaching the assistant. Please try again.",
          error: true,
          onRetry: () => {
            setMessages((prev) => prev.filter((m) => m.id !== errorId))
            doSend(text)
          },
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  function handleSubmit(e) {
    e.preventDefault()
    const text = input.trim()
    if (!text || loading) return
    send(text)
  }

  function send(text) {
    setInput('')
    doSend(text)
  }

  function handleClear() {
    setMessages([WELCOME_MESSAGE])
    setConversationState(null)
    setPackageState(null)
  }

  function bookPackage(packageName, travellers) {
    setOpen(false)
    onBookPackage(packageName, travellers)
  }

  return (
    <>
      <button
        type="button"
        className={`chat-fab ${open ? 'chat-fab-open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close Moksha AI' : 'Ask Moksha AI'}
        aria-expanded={open}
        aria-controls={open ? 'moksha-ai-panel' : undefined}
      >
        {open ? <i className="fas fa-times" aria-hidden="true" /> : (
          <>
            <span className="chat-fab-sparkle" aria-hidden="true">✧</span>
            <span className="chat-fab-label">Ask Moksha AI</span>
          </>
        )}
      </button>

      {open && (
        <div className="chat-panel" id="moksha-ai-panel">
          <div className="chat-panel-header">
            <div className="chat-panel-header-title">
              <i className="fas fa-om"></i>
              <span>MokshaYatra AI{!liveEnabled && ' · FAQ mode'}</span>
            </div>
            <div className="chat-panel-header-actions">
              <button onClick={handleClear} title="Clear conversation"><i className="fas fa-broom"></i></button>
              <button onClick={() => setOpen(false)} title="Close"><i className="fas fa-times"></i></button>
            </div>
          </div>

          <div className="chat-panel-messages" ref={scrollRef}>
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} onBookPackage={onBookPackage ? bookPackage : undefined} onTourLink={() => setOpen(false)} />
            ))}
            {loading && (
              <div className="chat-msg-row chat-msg-bot">
                <div className="chat-avatar chat-avatar-bot"><i className="fas fa-om"></i></div>
                <div className="chat-bubble chat-typing">
                  <span></span><span></span><span></span>
                </div>
              </div>
            )}
          </div>

          {usePackageGuide && (
            <div className="chat-package-actions">
              {!packageState ? (
                <button type="button" disabled={loading} onClick={() => send(PACKAGE_PROMPT)}>{PACKAGE_PROMPT}</button>
              ) : (
                <>
                  {packageState.step === 'preference' && PACKAGE_PREFERENCES.map((preference) => (
                    <button type="button" key={preference} disabled={loading} onClick={() => send(preference)}>{preference}</button>
                  ))}
                  <button type="button" disabled={loading} onClick={() => send('Cancel')}>Cancel suggestion</button>
                </>
              )}
            </div>
          )}

          <form className="chat-panel-input" onSubmit={handleSubmit}>
            <input
              type="text"
              placeholder="Ask about rituals, packages, or say 'recommend a package'..."
              maxLength={1000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
            />
            <button type="submit" disabled={loading || !input.trim()}>
              <i className="fas fa-paper-plane"></i>
            </button>
          </form>
        </div>
      )}
    </>
  )
}
