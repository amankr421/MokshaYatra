import React, { useEffect, useRef, useState } from 'react'
import { formatDate, formatINR } from '../utils/adminHelpers'
import { areas, categories, destinationPath, packagePath, tourStatuses, useTourismCatalog } from './catalog'
import { convertTour, draftTourQuote, getTourAdminCatalog, saveTourCatalog, sendQuote, tourInbox, updateTourStage, uploadTourPhoto } from './api'
import { QuoteSummary } from './MyTours'

const emptyDestination = { id: '', area: areas[0], category: categories[0], photos: [], published: false, featured: false }
const emptyPackage = { id: '', enabled: false, days: [{ title: '', text: '', stops: [] }] }
const newPhoto = { src: '', caption: '', author: '', source: '' }
const errorText = (error) => error.response?.data?.message || 'Could not save. Please try again.'

function Input({ label, value = '', onChange, required, type = 'text', multiline, maxLength, min, step, readOnly }) {
  const props = { value: value ?? '', onChange: (event) => onChange(event.target.value), required, maxLength, readOnly }
  return <label>{label}{multiline ? <textarea rows={3} {...props} /> : <input type={type} min={min} step={step} {...props} />}</label>
}

function Check({ label, checked, onChange }) {
  return <label className="tour-check"><input type="checkbox" checked={!!checked} onChange={(event) => onChange(event.target.checked)} />{label}</label>
}

function Select({ label, value = '', onChange, options, required = false }) {
  return <label>{label}<select value={value} onChange={(event) => onChange(event.target.value)} required={required}>
    {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select></label>
}

function Multi({ label, values = [], options, onChange }) {
  const [search, setSearch] = useState('')
  const matches = options.filter(([id, name]) => matchesSearch(search, id, name))
  return <fieldset className="tour-checkbox-picker">
    <legend>{label}</legend>
    <label>Search destinations<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
    <div className="tour-checkbox-options">
      {matches.map(([id, name]) => <Check key={id} label={name} checked={values.includes(id)}
        onChange={(checked) => onChange(checked ? [...values, id] : values.filter((value) => value !== id))} />)}
      {!matches.length && <p>No matching destinations.</p>}
    </div>
    <small>{values.length} selected</small>
  </fieldset>
}

const matchesSearch = (search, ...parts) => parts.join(' ').toLowerCase().includes(search.trim().toLowerCase())
const photoUrl = (src) => /^(?:https:\/\/|\/assets\/tourism\/|\/api\/tourism\/photos\/)/.test(src || '')

function AdminPhoto({ photo, className = '', text = 'No photo' }) {
  const [broken, setBroken] = useState('')
  return <div className={className}>
    {photoUrl(photo?.src) && photo.src !== broken
      ? <img key={photo.src} src={photo.src} alt={photo.caption || ''} loading="lazy" onError={() => setBroken(photo.src)} />
      : <span>{text}</span>}
  </div>
}

async function resizePhoto(file) {
  if (file.size > 15 * 1024 * 1024) throw new Error('Choose a photo under 15 MB.')
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    for (const edge of [1440, 1040, 760, 520]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height))
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.78))
      if (blob?.type === 'image/webp' && blob.size <= 65 * 1024) {
        return { webp: btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer()))), width: canvas.width, height: canvas.height }
      }
    }
    throw new Error('This photo could not be resized. Use a smaller photo or an HTTPS image URL.')
  } finally { image.close() }
}

function EditPhoto({ photo, onChange, setUploading }) {
  const [error, setError] = useState('')
  const replacePhoto = (fields) => onChange({ ...newPhoto, caption: photo.caption, ...fields })

  async function upload(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setError(''); setUploading(true)
    try {
      const { webp, width, height } = await resizePhoto(file)
      const { src } = await uploadTourPhoto(webp)
      replacePhoto({ src, width, height })
    } catch (e) { setError(e.response?.data?.message || e.message || 'Could not upload this photo.') }
    finally { setUploading(false) }
  }

  return <div className="tour-admin-photo-fields">
    <AdminPhoto photo={photo} className="tour-admin-photo-preview" text="Photo preview" />
    <Input label="Photo URL or bundled asset" value={photo.src} required onChange={(src) => replacePhoto({ src })} />
    <label>Upload photo<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={upload} /></label>
    <Input label="Photo Title / Caption" value={photo.caption} required maxLength={180} onChange={(caption) => onChange({ ...photo, caption })} />
    <Input label="Photographer / Image Credit" value={photo.author} maxLength={180} onChange={(author) => onChange({ ...photo, author })} />
    <Input label="Original Source URL" type="url" value={photo.source} onChange={(source) => onChange({ ...photo, source })} />
    {error && <p className="tour-error" role="alert">{error}</p>}
  </div>
}

function Rows({ label, items = [], onChange, make, render, max = 12, cover = false }) {
  return <fieldset className={cover ? 'tour-photo-cards' : 'tour-admin-stack'}>
    <legend>{label}</legend>
    {items.map((item, index) => <div className="tour-admin-stack" key={index}>
      {render(item, (next) => onChange(items.map((old, i) => i === index ? next : old)), index)}
      <div className="tour-actions">
        {cover && (index === 0 ? <span className="tour-record-status">Cover photo</span> : <button className="tour-button tour-button-outline" type="button"
          onClick={() => onChange([item, ...items.filter((_, i) => i !== index)])}>Set as cover</button>)}
        <button className="tour-button tour-button-outline" type="button" onClick={() => onChange(items.filter((_, i) => i !== index))}>Remove {index + 1}</button>
        {index > 0 && <button className="tour-button tour-button-outline" type="button" onClick={() => {
          const ordered = [...items]; [ordered[index - 1], ordered[index]] = [ordered[index], ordered[index - 1]]
          onChange(ordered)
        }}>Move up</button>}
      </div>
    </div>)}
    {items.length < max && <div className="tour-actions"><button className="tour-button tour-button-outline" type="button" onClick={() => onChange([...items, make()])}>{cover ? 'Add photo' : 'Add item'}</button></div>}
  </fieldset>
}

function CatalogForm({ kind, current, destinations, save, busy, message, error }) {
  const isDestination = kind === 'destinations'
  const [draft, setDraft] = useState(current)
  const [uploading, setUploading] = useState(false)
  const [tab, setTab] = useState('basic')
  const [invalidField, setInvalidField] = useState(null)
  const preview = useRef(null)
  const tabs = isDestination
    ? [['basic', 'Basic Info'], ['history', 'History'], ['photos', 'Photos'], ['hotels', 'Hotels'], ['transport', 'Transport'], ['visitor', 'Visitor Information']]
    : [['basic', 'Basic Info'], ['itinerary', 'Itinerary'], ['photos', 'Photos'], ['services', 'Services'], ['transport', 'Transport'], ['visitor', 'Traveller Information']]
  useEffect(() => {
    if (!invalidField) return
    invalidField.reportValidity()
    setInvalidField(null)
  }, [invalidField])
  const panel = (id, contents) => <section id={`editor-panel-${id}`} data-tab={id} role="tabpanel" aria-labelledby={`editor-tab-${id}`}
    className="tour-editor-panel" hidden={tab !== id}>{contents}</section>
  const related = destinations.filter((entry) => entry.id !== draft.id).map(({ id, title }) => [id, title])
  const all = destinations.map(({ id, title, published }) => [id, title + (published ? '' : ' (draft)')])
  const cover = isDestination ? draft.photos?.[0] : destinations.find((place) => place.id === draft.image)?.photos?.[0]
  const status = catalogStatus(current, isDestination)
  const publicPath = status === 'Published' && (isDestination ? destinationPath(current.id) : packagePath(current.id))
  const update = (key, value) => setDraft((entry) => ({ ...entry, [key]: value }))
  const input = (key, label, props) => <Input key={key} label={label} value={draft[key]} onChange={(value) => update(key, value)} {...props} />
  const listInput = (key, label) => <Input key={key} label={label} multiline
    value={typeof draft[key] === 'string' ? draft[key] : (draft[key] || []).join('\n')} onChange={(value) => update(key, value)} />
  function submit(event) {
    event.preventDefault()
    if (uploading || busy) return
    const invalid = Array.from(event.currentTarget.elements).find((field) => field.willValidate && !field.validity.valid)
    if (invalid) {
      setTab(invalid.closest('[data-tab]').dataset.tab)
      setInvalidField(invalid)
      return
    }
    const fields = { ...draft }
    for (const key of ['aliases', 'activities', 'inclusions', 'extras', 'exclusions', 'travellers']) {
      if (typeof fields[key] === 'string') fields[key] = fields[key].split('\n').map((value) => value.trim()).filter(Boolean)
    }
    if (typeof fields.coordinates === 'string') {
      fields.coordinates = fields.coordinates.trim() ? fields.coordinates.split(',').map(Number) : undefined
    }
    if (!isDestination) fields.pricePaise = draft.price ? Math.round(Number(draft.price) * 100) : draft.price === '' ? null : draft.pricePaise ?? null
    save(fields)
  }

  return <form className="tour-form tour-admin-editor" onSubmit={submit} noValidate>
    <header className="tour-record-heading">
      <div><h2>{current.id ? 'Edit' : 'Add'} {isDestination ? 'destination' : 'travel package'}</h2>
        {draft.title && <p>{draft.title}</p>}</div>
      <span className="tour-record-status" data-status={status}>{status}</span>
    </header>
    <div className="tour-editor-tabs" role="tablist" aria-label="Editor sections" onKeyDown={(event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      const index = tabs.findIndex(([id]) => id === tab)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
      setTab(tabs[next][0])
      event.currentTarget.children[next].focus()
    }}>
      {tabs.map(([id, label]) => <button key={id} type="button" id={`editor-tab-${id}`} role="tab" aria-selected={tab === id}
        aria-controls={`editor-panel-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    <fieldset className="tour-editor-fields" disabled={uploading || busy}>
    {panel('basic', <>
    <div className="tour-form-grid">
      {input('id', 'URL identifier (lowercase with hyphens)', { required: true, readOnly: !!current.id, maxLength: 64 })}
      {input('title', 'Title', { required: true, maxLength: 120 })}
    </div>
    {input('summary', 'Short introduction', { multiline: true, required: true, maxLength: isDestination ? 240 : 430 })}
    {isDestination ? <>
      <div className="tour-form-grid">
        <Select label="Location" value={draft.area} options={areas.map((value) => [value, value])} onChange={(value) => update('area', value)} />
        <Select label="Category" value={draft.category} options={categories.map((value) => [value, value])} onChange={(value) => update('category', value)} />
        <Check label="Feature on the public website" checked={draft.featured} onChange={(value) => update('featured', value)} />
        <Check label="Publish destination" checked={draft.published} onChange={(value) => update('published', value)} />
      </div>
      {listInput('aliases', 'Alternate names and keywords (one per line)')}
    </> : <div className="tour-form-grid">
      {input('duration', 'Duration', { required: true, maxLength: 70 })}
      <Input label="Provisional group price in INR (1–4 travellers)" type="number" min="1" step="0.01"
        value={draft.price ?? (draft.pricePaise ? draft.pricePaise / 100 : '')} onChange={(value) => setDraft((entry) => ({ ...entry, price: value, priceApproved: false }))} />
      {!draft.archived && !draft.quoteOnly && <>
        <Check label="Show this itinerary on the public site" checked={draft.enabled} onChange={(value) => update('enabled', value)} />
        <Check label="Approve this starting price for public display" checked={draft.priceApproved} onChange={(value) => update('priceApproved', value)} />
      </>}
    </div>}
    </>)}
    {isDestination ? <>
      {panel('history', input('history', 'History and significance', { multiline: true, required: true, maxLength: 4000 }))}
      {panel('visitor', <>
      <div className="tour-form-grid">
        {input('address', 'Address', { required: true, maxLength: 230 })}
        <Input label="Verified latitude, longitude" value={Array.isArray(draft.coordinates) ? draft.coordinates.join(', ') : draft.coordinates} onChange={(value) => update('coordinates', value)} />
        {input('source', 'Official visitor information source', { type: 'url', required: true })}
        {input('verifiedOn', 'Date verified', { type: 'date', required: true })}
        {[
          ['hours', 'Opening hours'], ['fee', 'Entry fee'], ['bestTime', 'Best time to visit'], ['visitDuration', 'Visit duration'],
          ['photography', 'Photography restrictions'], ['accessibility', 'Accessibility'],
        ].map(([key, label]) => input(key, label, { maxLength: 250 }))}
      </div>
      {input('guidelines', 'Visitor guidelines', { multiline: true, maxLength: 1000 })}
      {listInput('activities', 'Things to do (one per line)')}
      <Multi label="Related destinations" values={draft.related} options={related} onChange={(value) => update('related', value)} />
      </>)}
      {panel('transport', <fieldset className="tour-form-grid"><legend>Verified transport details</legend>
        {[
          ['airport', 'Gaya Airport'], ['rail', 'Gaya Junction'], ['bus', 'Local bus stand'],
          ['local', 'Taxis and autos'], ['road', 'Road access'], ['parking', 'Parking'],
        ].map(([key, label]) => <Input key={key} label={label} maxLength={290} value={draft.transport?.[key]}
          onChange={(value) => update('transport', { ...draft.transport, [key]: value })} />)}
      </fieldset>)}
      {panel('photos', <>
      <p>Only add photos you have permission to publish. Fill in credit and source information when the image terms require it.</p>
      <Rows label="Gallery photos" items={draft.photos} make={() => ({ ...newPhoto })} cover
        onChange={(items) => update('photos', items)} render={(photo, change) => <EditPhoto photo={photo} onChange={change} setUploading={setUploading} />} />
      </>)}
      {panel('hotels', <Rows label="Nearby stays" max={8} items={draft.hotels} make={() => ({ name: '', address: '' })}
        onChange={(items) => update('hotels', items)} render={(hotel, change) => <div className="tour-admin-stack">
          <div className="tour-form-grid">
            {[
              ['name', 'Hotel name'], ['address', 'Address'], ['category', 'Accommodation category'],
              ['distance', 'Verified distance'], ['website', 'Official website'],
            ].map(([key, label]) => <Input key={key} label={label} value={hotel[key]} required={['name', 'address'].includes(key)}
              onChange={(value) => change({ ...hotel, [key]: value })} />)}
          </div>
          <Check label="Include a licensed hotel photo" checked={hotel.photo} onChange={(value) => change({ ...hotel, photo: value ? { ...newPhoto } : undefined })} />
          {hotel.photo && <EditPhoto photo={hotel.photo} onChange={(value) => change({ ...hotel, photo: value })} setUploading={setUploading} />}
        </div>} />)}
    </> : <>
      {panel('photos', <>
        <Select label="Destination cover image" value={draft.image} required options={[[ '', 'Choose a destination' ], ...all]}
          onChange={(value) => update('image', value)} />
        <AdminPhoto photo={cover} className="tour-admin-photo-preview" text="Cover preview" />
      </>)}
      {panel('itinerary', <Rows label="Day-by-day itinerary" max={14} items={draft.days} make={() => ({ title: '', text: '', stops: [] })}
        onChange={(items) => update('days', items)} render={(day, change, index) => <div className="tour-admin-stack">
          <Input label={`Day ${index + 1} title`} value={day.title} required onChange={(value) => change({ ...day, title: value })} />
          <Input label="Plan for the day" multiline value={day.text} required onChange={(value) => change({ ...day, text: value })} />
          <Multi label="Main itinerary stops" values={day.stops} options={all}
            onChange={(value) => change({ ...day, stops: value })} />
          <Multi label="Alternative stops" values={day.alternatives || []} options={all}
            onChange={(value) => change({ ...day, alternatives: value })} />
        </div>} />)}
      {panel('services', <>
      {listInput('inclusions', 'Inclusions (one per line)')}
      {listInput('extras', 'Optional paid services (one per line)')}
      {listInput('exclusions', 'Exclusions (one per line)')}
      {input('accommodation', 'Accommodation', { multiline: true, maxLength: 1100 })}
      {input('guide', 'Guide availability', { multiline: true, maxLength: 1100 })}
      </>)}
      {panel('transport', <>
      {input('transport', 'Transportation', { multiline: true, maxLength: 1100 })}
      {input('pickup', 'Pickup and drop-off', { multiline: true, maxLength: 1100 })}
      </>)}
      {panel('visitor', <>
      {listInput('travellers', 'Suitable for (one per line)')}
      {input('guidelines', 'Travel guidelines', { multiline: true, maxLength: 1100 })}
      </>)}
    </>}
    </fieldset>
    <div className="tour-editor-actions tour-actions">
      {error && <p className="tour-error" role="alert">{error}</p>}
      {message && <p className="tour-success" role="status">{message}</p>}
      {uploading && <p role="status">Uploading photo…</p>}
      <button className="tour-button tour-button-outline" type="button" onClick={() => preview.current.showModal()}>Preview</button>
      <button className="tour-button" type="submit" disabled={busy || uploading}>{busy ? 'Saving…' : 'Save Changes'}</button>
    </div>
    <dialog ref={preview} className="tour-editor-preview" aria-labelledby="tour-preview-title">
      <div className="tour-record-heading"><p>Preview</p><button className="tour-button tour-button-outline" type="button" onClick={() => preview.current.close()}>Close</button></div>
      <div className="tour-admin-stack">
        <AdminPhoto photo={cover} className="tour-preview-cover" />
        <div><small>{isDestination ? [draft.area, draft.category].filter(Boolean).join(' · ') : draft.duration}</small>
          <h2 id="tour-preview-title">{draft.title || (isDestination ? 'Untitled destination' : 'Untitled package')}</h2></div>
        {draft.summary && <p>{draft.summary}</p>}
        {isDestination ? draft.history && <p>{draft.history}</p> : draft.days?.map((day, index) =>
          (day.title || day.text) && <div key={index}><h3>{day.title || `Day ${index + 1}`}</h3><p>{day.text}</p></div>)}
        {publicPath && <a className="tour-arrow" href={publicPath} target="_blank" rel="noreferrer">Open public page ↗</a>}
      </div>
    </dialog>
  </form>
}

function catalogStatus(item, isDestination) {
  if (item.archived) return 'Archived'
  if (item.quoteOnly) return 'Quote only'
  return (isDestination ? item.published : item.enabled) ? 'Published' : 'Draft'
}

export function TourismCatalogAdmin({ kind, sessionExpired }) {
  const [data, setData] = useState(null)
  const [selected, setSelected] = useState(null)
  const [search, setSearch] = useState('')
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    getTourAdminCatalog(controller.signal).then((catalog) => { if (!controller.signal.aborted) setData(catalog) }).catch((e) => {
      if (controller.signal.aborted) return
      if (e.response?.status === 401) sessionExpired()
      else setError('Could not load the tourism catalog.')
    })
    return () => controller.abort()
    // Session callback is used only for authentication failures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision])

  async function save(fields) {
    setBusy(true); setMessage(''); setError('')
    try {
      const { data: entry } = await saveTourCatalog(kind, fields.id, fields)
      setData((current) => ({ ...current, [kind]: [...current[kind].filter((item) => item.id !== entry.id), entry] }))
      setSelected(entry.id)
      setRevision((value) => value + 1)
      setMessage('Saved. Public pages pick up changes on refresh.')
    } catch (e) {
      if (e.response?.status === 401) sessionExpired()
      else setError(errorText(e))
    } finally { setBusy(false) }
  }
  const isDestination = kind === 'destinations'
  const record = data?.[kind].find((item) => item.id === selected)
  const title = isDestination ? 'Destinations' : 'Travel packages'
  const editing = selected !== null
  const records = data?.[kind].filter((item) =>
    matchesSearch(search, item.title, item.id, item.area, item.category, item.duration, catalogStatus(item, isDestination)))
  function select(id) {
    setSelected(id)
    setMessage('')
    setError('')
  }

  return <section className="table-card admin-inset tour-admin-stack tour-admin-catalog">
    {error && !editing && <p className="tour-error" role="alert">{error}</p>}
    {data ? <>
      {editing ? <>
        <div><button className="tour-button tour-button-outline" type="button" onClick={() => select(null)} disabled={busy}>← All {title.toLowerCase()}</button></div>
        <CatalogForm key={selected + revision} kind={kind} current={record || (isDestination ? emptyDestination : emptyPackage)}
          destinations={data.destinations} save={save} busy={busy} message={message} error={error} />
      </> : <>
        <div className="tour-editor-bar tour-record-heading">
          <h2>{title}</h2>
          <button className="tour-button" type="button" onClick={() => select('')}>Add {isDestination ? 'destination' : 'package'}</button>
        </div>
        <label className="tour-catalog-search">Search {title.toLowerCase()}
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        {records.length ? <ul className="tour-catalog-records">
          {records.map((item) => {
            const status = catalogStatus(item, isDestination)
            const place = isDestination ? item : data.destinations.find(({ id }) => id === item.image)
            return <li key={item.id}>
              <AdminPhoto photo={place?.photos?.[0]} className="tour-record-thumbnail" />
              <div><strong>{item.title}</strong><small>{isDestination ? [item.area, item.category].filter(Boolean).join(' · ') : item.duration}</small></div>
              <span className="tour-record-status" data-status={status}>{status}</span>
              <button className="tour-button tour-button-outline" type="button" aria-label={`Edit ${item.title}`} onClick={() => select(item.id)}>Edit</button>
            </li>
          })}
        </ul> : <p>No {title.toLowerCase()} match your search.</p>}
      </>}
    </> : !error && <p role="status">Loading tourism catalog…</p>}
  </section>
}

function QuoteEditor({ entry, busy, onSave }) {
  const initial = entry.quote
  const [items, setItems] = useState(initial?.items.map((item) => ({ label: item.label, amount: item.amountPaise / 100 })) || [{ label: '', amount: '' }])
  const [journey, setJourney] = useState(initial?.journey || '')
  const [terms, setTerms] = useState(initial?.terms || '')
  const [inclusions, setInclusions] = useState(initial?.inclusions || '')
  const [exclusions, setExclusions] = useState(initial?.exclusions || '')
  const [preview, setPreview] = useState(null)
  const [draftNote, setDraftNote] = useState('')
  const [validUntil, setValidUntil] = useState(initial?.validUntil || '')
  const [travelDate, setTravelDate] = useState(initial?.travelDate || (entry.preferences.planner?.dateFlexible ? '' : entry.preferences.date))
  const [servicesConfirmed, setServicesConfirmed] = useState(initial?.servicesConfirmed || false)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  useEffect(() => {
    if (initial) return
    const controller = new AbortController()
    draftTourQuote(entry.reference, controller.signal).then((draft) => {
      if (controller.signal.aborted) return
      if (draft.items.length) setItems((current) => current.length === 1 && !current[0].label ? draft.items.map((item) => ({ label: item.label, amount: item.amountPaise / 100 })) : current)
      setJourney((value) => value || draft.journey)
      setTerms((value) => value || draft.terms)
      setDraftNote(draft.note)
    }).catch(() => { if (!controller.signal.aborted) setDraftNote('Automatic rates could not be loaded. Verify the draft manually.') })
    return () => controller.abort()
  }, [entry.reference, initial])
  if (preview) return <div className="tour-form">
    <h3>Quotation preview</h3><QuoteSummary quote={preview} />
    <div className="tour-actions"><button className="tour-button tour-button-outline" type="button" disabled={busy} onClick={() => setPreview(null)}>Back to edit</button>
      <button type="button" className="tour-button" disabled={busy} onClick={() => onSave(preview)}>Send quotation</button></div>
  </div>
  return <form className="tour-form" onSubmit={(event) => {
    event.preventDefault()
    const charges = items.map((item) => ({ label: item.label, amountPaise: Math.round(Number(item.amount) * 100) }))
    setPreview({
      items: charges, totalPaise: charges.reduce((total, item) => total + item.amountPaise, 0),
      journey, terms, inclusions, exclusions, validUntil, travelDate, servicesConfirmed, requestKey: crypto.randomUUID(), previousRevision: initial?.revision || null,
    })
  }}>
    {draftNote && <p>{draftNote}</p>}
    <Rows label="Itemized quotation" items={items} onChange={setItems} make={() => ({ label: '', amount: '' })} max={25}
      render={(item, change) => <div className="tour-form-grid">
        <Input label="Item or service" value={item.label} required maxLength={160} onChange={(label) => change({ ...item, label })} />
        <Input label="Amount in INR" value={item.amount} required type="number" min="0" step="0.01" onChange={(amount) => change({ ...item, amount })} />
      </div>} />
    <p><strong>Total {formatINR(items.reduce((total, item) => total + Number(item.amount || 0), 0))}</strong></p>
    <Input label="Agreed route, pickup, hotel, vehicle and guide arrangements" value={journey} onChange={setJourney} multiline required maxLength={3500} />
    <Input label="Payment, exclusions and cancellation terms" value={terms} onChange={setTerms} multiline required maxLength={2000} />
    <Input label="Included arrangements" value={inclusions} onChange={setInclusions} multiline maxLength={1600} />
    <Input label="Excluded arrangements" value={exclusions} onChange={setExclusions} multiline maxLength={1600} />
    <Input label="Quotation valid through" type="date" value={validUntil} onChange={setValidUntil} min={today} required />
    <Input label="Confirmed travel date" type="date" value={travelDate} onChange={setTravelDate} min={today} required />
    <Check label="I have verified the availability of the services in this quotation" checked={servicesConfirmed} onChange={setServicesConfirmed} />
    <div className="tour-actions"><button className="tour-button" type="submit" disabled={busy || items.length === 0 || !servicesConfirmed}>Preview quotation</button></div>
  </form>
}

export function TourismInbox({ sessionExpired, onOpenBooking, bookingRevision, quotations = false }) {
  const [data, setData] = useState(null)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [stage, setStage] = useState(quotations ? 'quoted' : '')
  const [selected, setSelected] = useState('')
  const [editing, setEditing] = useState(false)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const { destinations } = useTourismCatalog()
  const labels = new Map(destinations.map((item) => [item.id, item.title]))
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => tourInbox({ search, stage, page }, controller.signal).then((result) => {
      if (!controller.signal.aborted) setData(result)
    }).catch((e) => {
      if (controller.signal.aborted) return
      if (e.response?.status === 401) sessionExpired()
      else setError('Could not load tourism enquiries.')
    }), search ? 220 : 0)
    return () => { clearTimeout(timer); controller.abort() }
    // Session callback is used only for authentication failures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, stage, page, revision, bookingRevision])

  async function change(operation, message) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await operation()
      setNotice(message)
      setEditing(false)
      setRevision((value) => value + 1)
    } catch (e) {
      if (e.response?.status === 401) sessionExpired()
      else setError(errorText(e))
    } finally { setBusy(false) }
  }

  const labelsForFilter = ['received', 'under_review', 'quoted', 'accepted', 'declined', 'payment_pending', 'cancelled']
  const visible = selected ? data?.data.filter((entry) => entry.reference === selected) : data?.data
  return <section className="tour-admin-stack tour-admin-list">
    {!selected && !quotations && data?.stats && <p><strong>New enquiries</strong> · {data.stats.newEnquiries}</p>}
    {!selected && <div className="tour-selectors">
      <label>Search<input type="search" placeholder="Reference, package, name or email" value={search} maxLength={120}
        onChange={(event) => { setSearch(event.target.value); setPage(1) }} /></label>
      <Select label="Enquiry stage" value={stage} options={[[ '', 'All stages' ], ...labelsForFilter.map((value) => [value, value === 'payment_pending' ? 'Converted bookings' : tourStatuses[value]])]}
        onChange={(value) => { setStage(value); setPage(1) }} />
      <button className="tour-button tour-button-outline" type="button" onClick={() => { setError(''); setRevision((value) => value + 1) }}>Refresh</button>
    </div>}
    {selected && <button type="button" className="tour-button tour-button-outline" onClick={() => { setSelected(''); setEditing(false) }}>Back to list</button>}
    {error && <p className="tour-error" role="alert">{error}</p>}
    {notice && <p className="tour-success" role="status">{notice}</p>}
    {!data && !error && <p role="status">Loading tourism enquiries…</p>}
    {data?.data.length === 0 && <p>No tourism enquiries match these filters.</p>}
    {!selected && <ul className="hybrid-records">{visible?.map((entry) => <li key={entry.reference}><div><strong>{entry.packageTitle}</strong>
      <p>{entry.name} · {formatDate(entry.preferences.date)} · {tourStatuses[entry.status]}</p></div>
      <button type="button" className="tour-button tour-button-outline" onClick={() => setSelected(entry.reference)}>View details</button></li>)}</ul>}
    {selected && visible?.map((entry) => {
      const details = entry.preferences
      return <section key={entry.reference} className="tour-admin-stack hybrid-detail">
        <h3>{entry.packageTitle} · {tourStatuses[entry.status]}</h3><p>{entry.reference} · Received {formatDate(entry.createdAt)}</p>
          <dl className="tour-facts">
            {[
              ['Traveller', entry.name], ['Email', entry.email], ['Mobile', entry.phone],
              ['Travel date', formatDate(details.date)], ['Group & duration', `${details.adults} adults, ${details.children} children, ${details.duration} days`],
              ['Pickup', details.pickup], ['Drop', details.drop], ['Vehicle', details.transport], ['Accommodation', details.accommodation],
              ['Meals', details.meals ? 'Requested' : ''],
              ['Guide & language', [details.guide, details.language].filter(Boolean).join(' · ')], ['Budget', details.budget],
              ['Selected stops', details.destinations.map((id) => labels.get(id) || id).join(', ')], ['Special requirements', details.special],
            ].filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {entry.quote && <QuoteSummary quote={entry.quote} />}
          {entry.quote && <p>Quotation issued {formatDate(entry.quote.issuedAt)} · {(entry.quoteHistory?.length || 0) + 1} version(s){entry.decisionAt ? ' · Response ' + formatDate(entry.decisionAt) : ''}</p>}
          <div className="tour-actions">
            {['received', 'declined'].includes(entry.status) && <button className="tour-button tour-button-outline" type="button" disabled={busy}
              onClick={() => change(() => updateTourStage(entry.reference, 'under_review'), 'Enquiry marked under review.')}>Review enquiry</button>}
            {['received', 'under_review', 'quoted', 'accepted', 'declined'].includes(entry.status) && <button className="tour-button tour-button-outline"
              type="button" disabled={busy} onClick={() => {
                if (window.confirm('Cancel this tourism enquiry?')) change(() => updateTourStage(entry.reference, 'cancelled'), 'Enquiry cancelled.')
              }}>Cancel enquiry</button>}
            {['accepted', 'payment_pending'].includes(entry.status) && !entry.booking && <button className="tour-button" type="button" disabled={busy || !entry.quote?.servicesConfirmed}
              onClick={() => change(() => convertTour(entry.reference), 'Tourism booking created. Payment is available in the customer dashboard.')}>Create booking for payment</button>}
            {entry.booking && <button className="tour-button" type="button" disabled={busy}
              onClick={() => change(() => onOpenBooking(entry.booking.id), 'Tourism booking opened.')}>Open payment & receipt</button>}
          </div>
          {!entry.quote?.servicesConfirmed && entry.status === 'accepted' && <p>Verify the services before creating a payable booking.</p>}
          {['received', 'under_review', 'quoted', 'declined'].includes(entry.status) && <button type="button" className="tour-button tour-button-outline" onClick={() => setEditing(!editing)}>
            {editing ? 'Close quotation editor' : entry.quote ? 'Prepare a revised quotation' : 'Prepare a quotation'}</button>}
          {editing && ['received', 'under_review', 'quoted', 'declined'].includes(entry.status) && <QuoteEditor key={entry.quote?.revision || entry.reference} entry={entry} busy={busy}
              onSave={(quote) => change(() => sendQuote(entry.reference, quote), 'Quotation sent to the customer dashboard.')} />
          }
      </section>
    })}
    {!selected && data && (page > 1 || page * data.limit < data.total) && <nav className="enquiry-pagination" aria-label="Tourism inbox pages">
      <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span>
      <button type="button" disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </section>
}
