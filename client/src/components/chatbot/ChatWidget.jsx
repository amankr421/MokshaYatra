import React, { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { sendChatMessage } from '../../services/aiService'
import { displayPrices } from '../../utils/packagePrices'
import { guidePackage, PACKAGE_PREFERENCES } from './packageGuide'
import { useTourismCatalog, destinationPath, packagePath } from '../../tourism/catalog'
import { tourismAnswer } from '../../tourism/guide'
import { exploreOptions, followUps, historyFor, MAX_CHATS, MAX_MESSAGES, readChats, titleFor, writeChats } from './chatHistory'
import ChatSidebar from './ChatSidebar'
import MessageBubble from './MessageBubble'
import '../../styles/chatbot.css'

export const Icon = ({ name }) => <i className={'fas ' + name} aria-hidden="true" />

function faqAnswer(text) {
  if (/pind\s*daan|पिंड\s*दान/i.test(text)) return 'Pind Daan is a Hindu ritual performed in remembrance of ancestors. Explore the Rituals section and confirm your family’s requirements with your priest.'
  if (/book|package|price|cost|trip|बुकिंग|पैकेज|कीमत/i.test(text)) return 'See the Packages section for Silver, Gold and Platinum, with prices and inclusions. Sign in, then select a package and enter your travel date and group size to book.'
  if (/payment|upi|utr|pay|भुगतान/i.test(text)) return 'If manual UPI is available, your booking shows the payment instructions. Submit your transaction reference and amount through the booking page for verification.'
  if (/location|map|where|address|gaya|गया|कहाँ/i.test(text)) return 'MokshaYatra is based in Gaya, Bihar. The Location section has a Google Map for Sita Kund.'
  return 'Ask me about Pind Daan, packages, booking, payments or Gaya Ji. The Contact section can help with other questions.'
}

const makeId = () => crypto.randomUUID()
const bottomDistance = (node) => node.scrollHeight - node.clientHeight - node.scrollTop
const narrowScreen = () => globalThis.matchMedia?.('(max-width: 600px)').matches ?? false

export default function ChatWidget(props) {
  const { currentUser, loading } = useAuth()
  const userId = currentUser?.id ?? currentUser?._id
  const owner = userId ? 'customer.' + userId : currentUser || loading ? null : 'guest'
  return <ChatWorkspace key={owner || 'unresolved'} owner={owner} user={currentUser} {...props} />
}

function ChatWorkspace({ owner, user, liveEnabled = true, localPackageGuide = false, prices = displayPrices, onBookPackage }) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [mobile, setMobile] = useState(narrowScreen)
  const [sidebar, setSidebar] = useState(false)
  const [data, setData] = useState(() => owner ? readChats(owner) : { chats: [], activeId: null })
  const [drafts, setDrafts] = useState({})
  const [pending, setPending] = useState(null)
  const [scrolled, setScrolled] = useState(false)
  const [notice, setNotice] = useState('')
  const [storageFailed, setStorageFailed] = useState(false)
  const tourism = useTourismCatalog(open)
  const active = data.chats.find(({ id }) => id === data.activeId)
  const messages = active?.messages || []
  const draftKey = active?.id || 'new'
  const input = drafts[draftKey] || ''
  const immersive = expanded || mobile
  const drawer = sidebar && (!expanded || mobile)
  const usePackageGuide = localPackageGuide || !liveEnabled
  const refs = useRef({ scroll: new Map(), shouldScroll: true, request: null, announcement: 0 })
  const panel = useRef(null)
  const area = useRef(null)
  const composer = useRef(null)
  const launcher = useRef(null)
  const closeButton = useRef(null)
  const historyButton = useRef(null)
  const sidebarClose = useRef(null)
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ')

  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 600px)')
    if (!media) return
    const update = () => setMobile(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (owner) setStorageFailed(!writeChats(owner, data))
  }, [owner, data])
  useEffect(() => {
    const state = refs.current
    return () => { state.request?.controller.abort(); clearTimeout(state.announcement) }
  }, [])
  useEffect(() => {
    if (!open || !immersive) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const viewport = window.visualViewport
    if (!viewport) return () => { document.body.style.overflow = previous }
    const update = () => {
      panel.current?.style.setProperty('--chat-viewport-height', viewport.height + 'px')
      panel.current?.style.setProperty('--chat-viewport-top', viewport.offsetTop + 'px')
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      document.body.style.overflow = previous
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [open, immersive])
  useEffect(() => {
    if (open) closeButton.current?.focus({ preventScroll: true })
  }, [open])
  useEffect(() => {
    if (drawer) sidebarClose.current?.focus()
  }, [drawer])
  useEffect(() => {
    if (!open || !composer.current) return
    const field = composer.current
    field.style.height = 'auto'
    field.style.height = Math.min(field.scrollHeight, 105) + 'px'
  }, [open, input, expanded])
  useEffect(() => {
    if (!open || !area.current) return
    const node = area.current
    node.scrollTop = refs.current.shouldScroll ? node.scrollHeight : refs.current.scroll.get(draftKey) || 0
    setScrolled(bottomDistance(node) > 100)
  }, [open, expanded, sidebar, draftKey, messages.length, messages.at(-1)?.id, pending])

  function announce(message) {
    clearTimeout(refs.current.announcement)
    setNotice(message)
    refs.current.announcement = setTimeout(() => setNotice(''), 2400)
  }

  function close(restoreFocus = true) {
    setOpen(false)
    setExpanded(false)
    setSidebar(false)
    if (restoreFocus) requestAnimationFrame(() => launcher.current?.focus())
  }

  function hideHistory(restoreFocus = true) {
    setSidebar(false)
    if (restoreFocus) requestAnimationFrame(() => historyButton.current?.focus())
  }

  function panelKeys(event) {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.stopPropagation()
      if (sidebar) hideHistory()
      else if (expanded && !mobile) setExpanded(false)
      else close()
    }
    if (event.key !== 'Tab' || (!immersive && !drawer)) return
    const items = [...panel.current.querySelectorAll('button:not([disabled]), a[href], input, textarea, [tabindex="0"]')]
      .filter((element) => !element.closest('[inert]') && element.getClientRects().length)
    const first = items[0]
    const last = items.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }

  function select(id) {
    refs.current.shouldScroll = !refs.current.scroll.has(id || 'new')
    setData((value) => ({ ...value, activeId: id }))
    if (drawer) hideHistory(false)
    requestAnimationFrame(() => closeButton.current?.focus({ preventScroll: true }))
  }

  function updateChat(id, change) {
    setData((value) => ({ ...value, chats: value.chats.map((chat) => chat.id === id ? change(chat) : chat) }))
  }

  async function generate(chatId, question, previous, replaceId) {
    if (refs.current.request) return
    const { content, packageBefore, conversationBefore } = question
    const controller = new AbortController()
    refs.current.request = { chatId, controller }
    setPending(chatId)
    const finish = (reply, states = {}) => {
      if (controller.signal.aborted) return
      const message = { ...reply, id: makeId(), role: 'assistant' }
      updateChat(chatId, (chat) => {
        const result = replaceId
          ? chat.messages.map((entry) => entry.id === replaceId ? message : entry)
          : [...chat.messages, message]
        const latest = result.at(-1) === message
        return { ...chat, ...(latest ? states : {}), messages: result.slice(-MAX_MESSAGES) }
      })
    }
    try {
      const guide = usePackageGuide ? guidePackage(packageBefore, content, prices) : null
      const travel = !guide && !packageBefore ? tourismAnswer(content, tourism) : null
      const personalPlan = /\bplan\b.*\b(?:day|trip|visit|journey)|nearby|accommodation/i.test(content)
      if (travel && (!liveEnabled || !personalPlan)) finish(travel)
      else if (guide || !liveEnabled) finish({
        content: guide?.content || faqAnswer(content), recommendation: guide?.recommendation,
      }, { packageState: guide?.state ?? null })
      else {
        const result = await sendChatMessage(content, historyFor(previous), conversationBefore, controller.signal)
        if (typeof result.answer !== 'string' || !result.answer.trim()) throw Error('Empty answer')
        const related = [...tourism.destinations.map((item) => ({ ...item, to: destinationPath(item.id) })),
          ...tourism.packages.map((item) => ({ ...item, to: packagePath(item.id) }))]
          .filter((item) => result.answer.toLowerCase().includes(item.title.toLowerCase()))
          .slice(0, 2).map((item) => ({ to: item.to, label: item.title }))
        finish({ content: result.answer, recommendation: result.recommendation, sources: result.sources,
          links: related.length ? related : travel?.links }, { conversationState: result.conversation_state })
      }
    } catch (error) {
      const status = error.response?.status
      const brief = status === 429 ? 'The live assistant has reached its request limit. Try again later.'
        : error.code === 'ECONNABORTED' ? 'The answer took longer than expected. You can retry it.'
          : 'The live assistant is temporarily unavailable. You can retry this question.'
      finish({ content: brief + '\n\n' + faqAnswer(content), error: true })
    } finally {
      if (!controller.signal.aborted) {
        refs.current.request = null
        setPending(null)
      }
    }
  }

  function send(value) {
    const text = value.trim()
    if (!text || text.length > 1000 || refs.current.request || !owner) return
    const chatId = active?.id || makeId()
    const question = { id: makeId(), role: 'user', content: text,
      packageBefore: active?.packageState ?? null, conversationBefore: active?.conversationState ?? null }
    const chat = { id: chatId, title: titleFor(text), ...active, messages: [...messages, question].slice(-MAX_MESSAGES) }
    refs.current.shouldScroll = true
    setDrafts((value) => ({ ...value, [draftKey]: '' }))
    setNotice('')
    setData((value) => ({ activeId: chatId, chats: [chat, ...value.chats.filter(({ id }) => id !== chatId)].slice(0, MAX_CHATS) }))
    if (drawer) hideHistory(false)
    if (!mobile) requestAnimationFrame(() => composer.current?.focus({ preventScroll: true }))
    void generate(chatId, question, messages)
  }

  function retry(id) {
    if (refs.current.request || !active) return
    const index = messages.findIndex((message) => message.id === id)
    const questionIndex = messages.findLastIndex((message, i) => i < index && message.role === 'user')
    if (questionIndex < 0) return
    void generate(active.id, messages[questionIndex], messages.slice(0, questionIndex), id)
  }

  function remove(id) {
    setData((value) => ({ activeId: !id || value.activeId === id ? null : value.activeId,
      chats: id ? value.chats.filter((chat) => chat.id !== id) : [] }))
    setDrafts((value) => id ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== id)) : {})
    if (id) refs.current.scroll.delete(id)
    else refs.current.scroll.clear()
    announce(id ? 'Conversation deleted' : 'Chat history cleared')
  }

  function vote(id, rating) {
    const selected = messages.find((message) => message.id === id)?.rating === rating ? null : rating
    updateChat(active.id, (chat) => ({ ...chat, messages: chat.messages.map((message) => message.id === id ? { ...message, rating: selected } : message) }))
    announce(selected ? (owner ? 'Feedback saved on this browser' : 'Feedback recorded') : 'Feedback removed')
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); announce('Response copied') }
    catch { announce('Copy unavailable. You can select the response text.') }
  }

  const lastQuestion = messages.findLast((message) => message.role === 'user')
  const lastReply = messages.at(-1)?.role === 'assistant' ? messages.at(-1) : null
  const suggestions = active?.packageState
    ? [...(active.packageState.step === 'preference' ? PACKAGE_PREFERENCES : []), 'Cancel suggestion'].map((text) => [text, text === 'Cancel suggestion' ? 'Cancel' : text])
    : followUps(lastQuestion?.content, lastReply)

  return <>
    <button type="button" ref={launcher} className={'chat-fab' + (open ? ' chat-fab-open' : '')}
      onClick={() => open ? close() : setOpen(true)} aria-label={open ? 'Close Moksha AI' : 'Ask Moksha AI'}
      aria-expanded={open} aria-controls={open ? 'moksha-ai-panel' : undefined}>
      {open ? <Icon name="fa-times" /> : <>
        <span className="chat-fab-sparkle" aria-hidden="true">✧</span>
        <span className="chat-fab-label">Ask Moksha AI</span>
      </>}
    </button>
    {open && <section ref={panel} className={'chat-panel' + (expanded ? ' chat-expanded' : '')} id="moksha-ai-panel"
      role={immersive ? 'dialog' : 'region'} aria-modal={immersive || undefined} aria-labelledby="moksha-ai-title" onKeyDown={panelKeys}>
      <header className="chat-panel-header">
        <button type="button" ref={historyButton} className="chat-icon" aria-label={sidebar ? 'Hide chat history' : 'Show chat history'}
          title={sidebar ? 'Hide chat history' : 'Show chat history'} aria-expanded={sidebar} aria-controls={sidebar ? 'moksha-chat-history' : undefined}
          onClick={() => setSidebar(!sidebar)}><Icon name="fa-columns" /></button>
        <Icon name="fa-om" />
        <div className="chat-brand"><strong id="moksha-ai-title">MokshaYatra AI</strong><small>Spiritual travel assistant</small></div>
        <button type="button" className="chat-icon" title="New Chat" aria-label="New Chat" onClick={() => select(null)}><Icon name="fa-edit" /></button>
        <button type="button" className="chat-icon chat-maximize" title={expanded ? 'Minimize' : 'Maximize'} aria-label={expanded ? 'Minimize' : 'Maximize'}
          onClick={() => { setSidebar(!expanded); setExpanded(!expanded) }}><Icon name={expanded ? 'fa-compress' : 'fa-expand'} /></button>
        <button type="button" ref={closeButton} className="chat-icon chat-close" title="Close chat" aria-label="Close chat" onClick={() => close()}><Icon name="fa-times" /></button>
      </header>

      <div className="chat-workspace">
        {sidebar && <>
          {drawer && <div className="chat-drawer-shade" aria-hidden="true" onClick={() => hideHistory()} />}
          <ChatSidebar drawer={drawer} closeRef={sidebarClose} name={name} chats={data.chats} activeId={data.activeId}
            busy={Boolean(pending)} storageFailed={storageFailed} onClose={hideHistory} onSelect={select} onQuick={send}
            onRename={(id, title) => { updateChat(id, (chat) => ({ ...chat, title })); announce('Conversation renamed') }}
            onRemove={remove} />
        </>}
        <div className="chat-main" inert={drawer || undefined}>
          <div className="chat-panel-messages" ref={area} tabIndex={0} onScroll={(event) => {
            const node = event.currentTarget
            refs.current.scroll.set(draftKey, node.scrollTop)
            refs.current.shouldScroll = bottomDistance(node) < 105
            setScrolled(!refs.current.shouldScroll)
          }} aria-label="Conversation">
            {!messages.length ? <div className="chat-welcome">
              <span className="chat-emblem"><Icon name="fa-om" /></span>
              <p className="chat-greeting">Namaste{user?.firstName ? ', ' + user.firstName : ''} <span aria-hidden="true">🙏</span></p>
              <h2><span className="chat-desktop-text">How can I guide you today?</span><span className="chat-mobile-text">How can I help with your sacred journey?</span></h2>
              <p className="chat-welcome-sub">Your spiritual travel companion.</p>
              <div className="chat-suggestions">
                {exploreOptions.map((option) => <button type="button" key={option.id} onClick={() => send(option.prompt)} disabled={Boolean(pending) || !owner}>
                  <Icon name={option.icon} />
                  <span><strong className="chat-desktop-text">{option.title}</strong><strong className="chat-mobile-text">{option.mobile}</strong>
                    <small>{option.detail}</small></span>
                  <Icon name="fa-chevron-right" />
                </button>)}
              </div>
            </div> : <div className="chat-thread" role="log" aria-label="Chat messages" aria-relevant="additions text">
              {messages.map((message) => <MessageBubble key={message.id} message={message} catalog={tourism}
                onCopy={copy} onVote={vote} onRetry={retry} busy={Boolean(pending)}
                onBookPackage={onBookPackage ? (...args) => { close(false); onBookPackage(...args) } : undefined} onTourLink={() => close(false)} />)}
              {pending === active?.id && <div className="chat-generating" role="status"><Icon name="fa-om" /> Preparing your answer...</div>}
              {lastReply && !pending && suggestions.length > 0 && <div className="chat-follow-ups" aria-label="Suggested follow-up questions">
                {suggestions.map(([label, prompt]) => <button type="button" key={label} onClick={() => send(prompt)}>{label} <span aria-hidden="true">↗</span></button>)}
              </div>}
            </div>}
          </div>
          <div className="chat-compose-wrap">
            {scrolled && messages.length > 0 && <button className="chat-jump" type="button" title="Jump to latest message" aria-label="Jump to latest message"
              onClick={() => { area.current.scrollTop = area.current.scrollHeight }}><Icon name="fa-arrow-down" /></button>}
            {notice && <p className="chat-notice" role="status">{notice}</p>}
            <form className="chat-panel-input" onSubmit={(event) => { event.preventDefault(); send(input) }}>
              <textarea ref={composer} rows={1} maxLength={1000} value={input} enterKeyHint="send" placeholder="Ask Moksha AI anything..."
                aria-label="Message Moksha AI" aria-describedby="moksha-ai-note"
                onChange={(event) => { const value = event.target.value; setDrafts((drafts) => ({ ...drafts, [draftKey]: value })) }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                    event.preventDefault(); send(input)
                  }
                }} />
              <div className="chat-composer-bar">
                <span><span className="chat-composer-sparkle" aria-hidden="true">✧</span> Moksha AI{!liveEnabled && <small> · FAQ mode</small>}</span>
                {input.length >= 900 && <small>{input.length}/1000</small>}
                <button type="submit" aria-label="Send message" title="Send message" disabled={Boolean(pending) || !input.trim() || !owner}><Icon name="fa-arrow-up" /></button>
              </div>
            </form>
            <p className="chat-disclaimer" id="moksha-ai-note">AI can make mistakes. Verify important information. <span>Keep sensitive details out of chat.</span></p>
          </div>
        </div>
      </div>
    </section>}
  </>
}
