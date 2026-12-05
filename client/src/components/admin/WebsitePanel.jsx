import React, { useEffect, useState } from 'react'
import { fetchSiteContent, removeSiteCard, saveHeroVideo, saveSiteCard, saveSiteImage } from '../../services/api'
import { BASE_GALLERY, BASE_VISITORS, DEFAULT_HERO_VIDEO, SITE_IMAGES, assetImage, mergeCards } from '../../utils/siteContentDefaults'

const EMPTY = { title: '', description: '', image: '', place: '', source: '', hidden: false }

function CardEditor({ item, kind, busy, onSave, onRemove }) {
  const [form, setForm] = useState({ ...EMPTY, ...item })
  const custom = item?.id && !item.id.startsWith('builtin-')
  const field = (name) => ({ value: form[name], onChange: (event) => setForm({ ...form, [name]: event.target.value }) })
  return <form className="website-editor" onSubmit={async (event) => {
    event.preventDefault()
    if (await onSave(kind, item?.id, form) && !item) setForm(EMPTY)
  }}>
    {form.image && <img className="website-preview" src={form.image.startsWith('https://') || form.image.startsWith('/assets/images/') ? form.image : undefined}
      alt="Card preview" loading="lazy" referrerPolicy="no-referrer" />}
    <label>Title<input {...field('title')} required maxLength={100} /></label>
    <label>Image link<input {...field('image')} required maxLength={1000} placeholder="https://…" /></label>
    {kind === 'visitor' && <>
      <label>Location or occasion<input {...field('place')} maxLength={100} /></label>
      <label>Source link<input {...field('source')} type="url" maxLength={1000} placeholder="https://…" /></label>
    </>}
    <label className="website-wide">Description<textarea {...field('description')} rows={3} maxLength={600} /></label>
    <label className="website-wide website-check"><input type="checkbox" checked={form.hidden}
      onChange={(event) => setForm({ ...form, hidden: event.target.checked })} /> Hide from public website</label>
    <div className="admin-booking-actions website-wide">
      <button className="modal-btn btn-primary" disabled={busy}>{item ? 'Save card' : 'Add card'}</button>
      {item?.kind && <button type="button" className="modal-btn btn-secondary" disabled={busy}
        onClick={() => onRemove(kind, item.id, custom)}>{custom ? 'Delete card' : 'Restore original card'}</button>}
    </div>
  </form>
}

function HeroVideoEditor({ savedVideo, busy, onSave }) {
  const [video, setVideo] = useState(savedVideo)
  const [preview, setPreview] = useState(savedVideo || DEFAULT_HERO_VIDEO)
  const [previewError, setPreviewError] = useState(false)
  const directLink = video.trim().startsWith('https://')
  return <form className="website-editor" onSubmit={async (event) => {
    event.preventDefault()
    await onSave(video.trim())
  }}>
    <label className="website-wide">Hero video URL
      <input type="url" placeholder="https://cdn.example.com/gaya.mp4" value={video} maxLength={1000}
        aria-describedby="hero-video-help" onChange={(event) => setVideo(event.target.value)} />
    </label>
    <p className="website-wide" id="hero-video-help">Paste a direct HTTPS video link. MP4 is recommended. Preview it here before saving it to the homepage.</p>
    <video className="website-video-preview website-wide" key={preview} src={preview} aria-label="Hero video preview"
      controls muted playsInline preload="metadata" onError={() => setPreviewError(true)} />
    {previewError && <p className="website-wide" role="alert">This video could not play. Check that the link opens a playable video file.</p>}
    <div className="admin-booking-actions website-wide">
      <button type="button" className="modal-btn btn-secondary" disabled={busy || !directLink} onClick={() => {
        if (preview !== video.trim()) setPreviewError(false)
        setPreview(video.trim())
      }}>Preview video</button>
      <button className="modal-btn btn-primary" disabled={busy || !directLink}>Save hero video</button>
      <button type="button" className="modal-btn btn-secondary" disabled={busy || !savedVideo}
        onClick={() => onSave('')}>Restore original video</button>
    </div>
  </form>
}

export default function WebsitePanel({ sessionExpired }) {
  const [tab, setTab] = useState('images')
  const [records, setRecords] = useState(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [selectedImage, setSelectedImage] = useState(SITE_IMAGES[0][0])
  const [imageInput, setImageInput] = useState('')
  const imageOverrides = new Map((records || []).filter(({ kind }) => kind === 'image').map(({ id, image }) => [id, image]))
  const heroVideo = records?.find(({ kind, id }) => kind === 'video' && id === 'hero')?.video || ''
  const cardKind = tab === 'gallery' ? 'gallery' : 'visitor'

  async function load() {
    const result = await fetchSiteContent(undefined, true)
    setRecords(result.data)
  }

  function showError(err) {
    if (err.response?.status === 401) sessionExpired()
    else setError(err.response?.data?.message || 'Could not load or save the website content.')
  }

  useEffect(() => {
    const controller = new AbortController()
    fetchSiteContent(controller.signal, true).then((result) => {
      if (controller.signal.aborted) return
      setRecords(result.data)
      setImageInput(result.data.find(({ kind, id }) => kind === 'image' && id === SITE_IMAGES[0][0])?.image || '')
    }).catch((err) => { if (!controller.signal.aborted) showError(err) })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function run(operation, message) {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await operation()
      await load()
      setStatus(message)
      return true
    } catch (err) {
      showError(err)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function saveImage(value) {
    if (await run(() => saveSiteImage(selectedImage, value), value ? 'Image saved.' : 'Original image restored.')) setImageInput(value)
  }

  return <section className="table-card website-panel">
    <div className="admin-inset">
      <h2>Manage website content</h2>
      <p>Use direct HTTPS media links. Changes appear when visitors reload the website.</p>
      <div className="admin-booking-actions">
        {Object.entries({ images: 'Website images', video: 'Hero video', visitor: 'Visitor cards', gallery: 'Gallery photos' }).map(([value, label]) =>
          <button type="button" key={value} aria-pressed={tab === value} className={`modal-btn ${tab === value ? 'btn-primary' : 'btn-secondary'}`}
            disabled={busy} onClick={() => { setTab(value); setError(''); setStatus('') }}>{label}</button>)}
      </div>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {!records && (error
        ? <button className="modal-btn btn-secondary" onClick={() => { setError(''); load().catch(showError) }}>Retry</button>
        : <p role="status">Loading content…</p>)}
      {records && tab === 'images' && <form className="website-editor" onSubmit={(event) => { event.preventDefault(); saveImage(imageInput.trim()) }}>
        <label>Choose website image<select value={selectedImage} disabled={busy} onChange={(event) => {
          setSelectedImage(event.target.value)
          setImageInput(imageOverrides.get(event.target.value) || '')
        }}>
          {SITE_IMAGES.map(([id, label]) => <option key={id} value={id}>{label} · {id}</option>)}
        </select></label>
        <label>Replacement image link<input type="url" placeholder="https://…" maxLength={1000} value={imageInput}
          onChange={(event) => setImageInput(event.target.value)} /></label>
        <img className="website-preview" src={imageInput.startsWith('https://') ? imageInput : SITE_IMAGES.find(([id]) => id === selectedImage)?.[2] || assetImage(selectedImage)}
          alt="Website image preview" referrerPolicy="no-referrer" />
        <div className="admin-booking-actions website-wide">
          <button className="modal-btn btn-primary" disabled={busy || !imageInput.trim()}>Save image</button>
          <button type="button" className="modal-btn btn-secondary" disabled={busy || !imageOverrides.has(selectedImage)}
            onClick={() => saveImage('')}>Restore original image</button>
        </div>
      </form>}
      {records && tab === 'video' && <HeroVideoEditor key={heroVideo} savedVideo={heroVideo} busy={busy}
        onSave={(url) => run(() => saveHeroVideo(url), url ? 'Hero video saved.' : 'Original hero video restored.')} />}
      {records && (tab === 'visitor' || tab === 'gallery') && <>
        <details key={cardKind + '-new'} className="website-card-row">
          <summary>{cardKind === 'visitor' ? 'Add a visitor card' : 'Add a gallery photo'}</summary>
          <CardEditor kind={cardKind} busy={busy} onSave={(kind, id, data) => run(() => saveSiteCard(kind, id, data), 'Card added.')} />
        </details>
        {mergeCards(cardKind === 'visitor' ? BASE_VISITORS : BASE_GALLERY, records, cardKind).map((item) =>
          <details key={item.id} className="website-card-row">
            <summary>{item.title}{item.hidden ? ' · Hidden' : ''}</summary>
            <CardEditor key={JSON.stringify(item)} item={item} kind={cardKind} busy={busy}
              onSave={(kind, id, data) => run(() => saveSiteCard(kind, id, data), 'Card saved.')}
              onRemove={(kind, id, custom) => {
                if (!custom || window.confirm('Delete this card from the website?')) run(() => removeSiteCard(kind, id), custom ? 'Card deleted.' : 'Original card restored.')
              }} />
          </details>)}
      </>}
    </div>
  </section>
}
