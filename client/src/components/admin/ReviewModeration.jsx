import React, { useEffect, useState } from 'react'
import { fetchModeration, moderateReview } from '../../services/api'

export default function ReviewModeration({ sessionExpired }) {
  const [filter, setFilter] = useState('pending')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchModeration(filter, page, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult(data)
    }).catch((err) => {
      if (controller.signal.aborted) return
      if (err.response?.status === 401) sessionExpired()
      else setError(err.response?.data?.message || 'Could not load reviews.')
    })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, page, revision])

  async function update(id, status) {
    if (status === 'removed' && !window.confirm('Permanently delete the text of this review?')) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await moderateReview(id, status)
      setResult(null)
      setMessage({ published: 'Review published.', hidden: 'Review hidden.', removed: 'Review deleted.' }[status])
      setRevision((count) => count + 1)
    } catch (err) {
      if (err.response?.status === 401) sessionExpired()
      else setError(err.response?.data?.message || 'Could not update the review.')
    } finally {
      setBusy(false)
    }
  }

  function changePage(next) { setError(''); setResult(null); setPage(next) }

  return <section className="table-card website-panel">
    <div className="admin-inset">
      <h2>Pilgrim reviews</h2>
      <p>Only published reviews appear on the homepage.</p>
      <label>Review status <select value={filter} disabled={busy} onChange={(event) => { setResult(null); setError(''); setMessage(''); setPage(1); setFilter(event.target.value) }}>
        <option value="pending">Pending review</option><option value="published">Published</option><option value="hidden">Hidden</option>
      </select></label>
      {error && <p className="admin-error" role="alert">{error} <button className="modal-btn btn-secondary" onClick={() => { setError(''); setRevision((count) => count + 1) }}>Retry</button></p>}
      {message && <p role="status">{message}</p>}
      {!result && !error && <p role="status">Loading reviews…</p>}
      {result?.data.length === 0 && <p>No reviews in this category.</p>}
      <ul className="admin-enquiries">{result?.data.map((review) => <li key={review._id}>
        <div><strong>{review.name}</strong> · {review.rating}/5 · {review.bookingId}</div>
        <p>{review.message}</p>
        <div className="admin-booking-actions">
          {filter !== 'published' && <button className="modal-btn btn-primary" disabled={busy} onClick={() => update(review._id, 'published')}>Publish</button>}
          {filter !== 'hidden' && <button className="modal-btn btn-secondary" disabled={busy} onClick={() => update(review._id, 'hidden')}>Hide</button>}
          <button className="modal-btn btn-secondary" disabled={busy} onClick={() => update(review._id, 'removed')}>Delete</button>
        </div>
      </li>)}</ul>
      {(page > 1 || result?.hasMore) && <nav className="admin-pagination" aria-label="Review pages">
        <button disabled={page === 1 || busy} onClick={() => changePage(page - 1)}>Previous</button>
        <span>Page {page}</span>
        <button disabled={!result?.hasMore || busy} onClick={() => changePage(page + 1)}>Next</button>
      </nav>}
    </div>
  </section>
}
