import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchMyEnquiries, replyToEnquiry, submitEnquiry } from '../../services/api'
import EnquiryThread from '../common/EnquiryThread'

export default function MyEnquiries({ token, onSessionExpired, thread, booking, unreadThreads }) {
  const [result, setResult] = useState(null)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [draft, setDraft] = useState(booking ? 'Booking ' + booking + '\n' : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetchMyEnquiries(token, page, controller.signal, thread).then((data) => {
      if (!controller.signal.aborted) setResult(data)
    }).catch((err) => {
      if (controller.signal.aborted) return
      if (err.response?.status === 401) onSessionExpired()
      else setError(err.response?.data?.message || 'Could not load your enquiries.')
    })
    return () => controller.abort()
    // The session callback is used only on authentication failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, page, revision, thread])

  function refresh() {
    setError('')
    setRevision((value) => value + 1)
  }

  async function send(operation, success) {
    if (busy) return false
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await operation()
      refresh()
      setNotice(success)
      return true
    } catch (err) {
      if (err.response?.status === 401) onSessionExpired()
      else setError(err.response?.data?.message || 'Could not send your message. Please try again.')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function start(event) {
    event.preventDefault()
    if (draft.trim() && await send(() => submitEnquiry(draft.trim(), token), 'Enquiry sent. Check here for the reply.')) {
      setDraft('')
      setPage(1)
    }
  }

  return (
    <section id="my-enquiries" className="traveller-card my-enquiries" aria-labelledby="my-enquiries-heading">
      <div className="enquiries-heading">
        <h2 id="my-enquiries-heading">Conversations with MokshaYatra</h2>
        <button type="button" className="traveller-button traveller-button-secondary" onClick={refresh}>Refresh replies</button>
      </div>
      {thread ? <Link to="/dashboard#my-enquiries">Show all enquiries</Link> : <form className="enquiry-compose" onSubmit={start}>
        <label>New enquiry
          <textarea rows={3} maxLength={2000} required value={draft} onChange={(event) => setDraft(event.target.value)} />
        </label>
        <button type="submit" disabled={busy || !draft.trim()}>Send enquiry</button>
      </form>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Loading enquiries…</p>}
      {result?.data.length === 0 && <p>{thread ? 'This enquiry is unavailable.' : 'Your enquiries and replies will appear here.'}</p>}
      {result?.data.map((item) => <EnquiryThread key={item._id} item={item} busy={busy} initiallyOpen={!!thread} unread={unreadThreads?.has(item._id)}
        onReply={(id, message) => send(() => replyToEnquiry(id, message, token), 'Reply sent.')} />)}
      {result && (page > 1 || page * result.limit < result.total) && (
        <nav className="enquiry-pagination" aria-label="Enquiry pages">
          <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page}</span>
          <button type="button" disabled={page * result.limit >= result.total} onClick={() => setPage(page + 1)}>Next</button>
        </nav>
      )}
    </section>
  )
}
