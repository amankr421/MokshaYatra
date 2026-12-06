import React from 'react'
import { creditGroups, modificationNotice } from '../../../shared/tourism/attribution.mjs'
import { useTourismCatalog } from './catalog'
import { useTourismSeo } from './seo'
import '../styles/tourism.css'

export default function Licenses() {
  const groups = creditGroups(useTourismCatalog(true, true))
  useTourismSeo({ title: 'Licenses', description: 'Image credits, source links and reuse terms for MokshaYatra.', path: '/licenses' })
  return <main className="tourism-page tour-credits"><div className="tour-width">
    <h1>Licenses</h1>
    {groups.map((group) => <section key={group.id} id={group.id} className="tour-section">
      <h2>{group.title}</h2><ul>
        {group.photos.map((photo, index) => <li key={`${photo.src}-${index}`}>
          <strong>{photo.caption}</strong>
          {photo.author && <> · {photo.author}</>}
          {photo.licenseUrl ? <> · <a href={photo.licenseUrl}>{photo.license || 'License'}</a></> : photo.license && <> · {photo.license}</>}
          {photo.source && <> · <a href={photo.source}>Original source</a></>}
          {photo.uses.length > 0 && <small>Used in {photo.uses.join(', ')}.</small>}
          {modificationNotice(photo) && <small>{modificationNotice(photo)}</small>}
        </li>)}
      </ul>
    </section>)}
  </div></main>
}
