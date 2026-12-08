import React, { useState } from 'react'
import '../../styles/enquiries.css'

const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
})

const categories = { booked: 'Booking customer', account: 'Signed-in customer', legacy: 'Older guest enquiry' }

export default function EnquiryThread({ item, admin = false, busy, onReply, onResolve, initiallyOpen, unread }) {
  const [draft, setDraft] = useState('')
  const messages = [{ author: 'customer', message: item.message, createdAt: item.createdAt }, ...item.replies]
  const latest = messages.at(-1)
  const status = item.resolvedAt ? 'Resolved' : latest.author === 'admin' ? 'Team replied' : admin ? 'Needs reply' : 'Waiting for the team'
  const canReply = item.category !== 'legacy' && item.replies.length < 40

  async function send(event) {
    event.preventDefault()
    if (!busy && draft.trim() && await onReply(item._id, draft.trim())) setDraft('')
  }

  return (
    <details className="enquiry-thread" open={initiallyOpen}>
      <summary>
        <span className="enquiry-summary-title">{admin && <strong>{item.name}</strong>}<span>{item.message}</span></span>
        <span className="enquiry-summary-meta">
          {admin && <span className={`enquiry-category enquiry-category-${item.category}`}>{categories[item.category]}</span>}
          <span>{status}</span>
          {!admin && unread && <span className="journey-status" data-tone="good">Unread reply</span>}
        </span>
      </summary>
      <div className="enquiry-thread-body">
        {admin && <a href={`mailto:${encodeURIComponent(item.email)}`}>{item.email}</a>}
        <ol className="enquiry-messages" aria-label="Conversation">
          {messages.map((entry, index) => (
            <li key={index} className={`enquiry-message enquiry-message-${entry.author}`}>
              <div><strong>{entry.author === 'admin' ? 'MokshaYatra team' : admin ? item.name : 'You'}</strong>
                <time dateTime={entry.createdAt}>{dateTime.format(new Date(entry.createdAt))}</time></div>
              <p>{entry.message}</p>
            </li>
          ))}
        </ol>
        {canReply ? (
          <form className="enquiry-compose" onSubmit={send}>
            <label>{admin ? 'Reply to customer' : 'Ask a follow-up'}
              <textarea rows={3} maxLength={2000} required value={draft} onChange={(event) => setDraft(event.target.value)} />
            </label>
            {!admin && item.resolvedAt && <small>Your follow-up will reopen this enquiry.</small>}
            <button type="submit" disabled={busy || !draft.trim()}>Send reply</button>
          </form>
        ) : <p>{item.category === 'legacy' ? 'Reply to this older enquiry by email.' : 'Start a new enquiry to continue this conversation.'}</p>}
        {admin && !item.resolvedAt && (
          <button className="modal-btn btn-secondary" type="button" disabled={busy}
            onClick={() => onResolve(item._id, item.replies.length)}>Mark resolved</button>
        )}
      </div>
    </details>
  )
}
