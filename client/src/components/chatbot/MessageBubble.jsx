import React from 'react'
import { Link } from 'react-router-dom'
import { destinationPath, packagePath } from '../../tourism/catalog'
import { formatINR } from '../../utils/adminHelpers'
import MarkdownLite, { safeChatHref } from './MarkdownLite'
import RecommendationCard from './RecommendationCard'

const SOURCE_LABELS = {
  knowledge_base: 'Knowledge Base',
  research_paper: 'Research Paper',
}
const Icon = ({ name }) => <i className={'fas ' + name} aria-hidden="true" />
const catalogDetail = /^\/(?:destinations|travel-packages)\/[a-z0-9-]+$/

function RelatedLinks({ links, catalog, onNavigate }) {
  return <div className="chat-related">{links.map(({ to, label }) => {
    const href = safeChatHref(to)
    if (!href) return null
    const place = catalog.destinations.find((item) => destinationPath(item.id) === href)
    const pack = [...catalog.packages, ...(catalog.customTour ? [catalog.customTour] : [])].find((item) => packagePath(item.id) === href)
    const photo = (place || catalog.destinations.find((item) => item.id === pack?.image))?.photos?.[0]
    const item = place || pack
    if (item) return <article className="chat-catalog-card" key={href}>
      {photo && <img src={photo.src} alt="" loading="lazy" />}
      <div><strong>{item.title}</strong>
        <small>{place?.area || [pack?.duration, pack?.pricePaise ? 'From ' + formatINR(pack.pricePaise / 100) : null].filter(Boolean).join(' · ')}</small>
        <p>{place?.summary || pack?.inclusions?.[0] || pack?.summary}</p>
        <Link to={href} onClick={onNavigate}>{place ? 'Explore destination' : 'View package'} <span aria-hidden="true">↗</span><span className="chat-sr-only"> {item.title}</span></Link>
      </div>
    </article>
    if (catalogDetail.test(href)) return null
    return href.startsWith('/')
      ? <Link className="chat-related-link" key={href} to={href} onClick={onNavigate}>{label} ↗</Link>
      : <a className="chat-related-link" key={href} href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a>
  })}</div>
}

export default function MessageBubble({ message, catalog, onBookPackage, onTourLink, onCopy, onVote, onRetry, busy }) {
  const isUser = message.role === 'user'
  return <article className={'chat-msg-row ' + (isUser ? 'chat-msg-user' : 'chat-msg-bot')}>
    {!isUser && <span className="chat-avatar"><Icon name="fa-om" /></span>}
    <div className="chat-bubble-col">
      {!isUser && <strong className="chat-author">MokshaYatra AI</strong>}
      <div className={'chat-bubble' + (message.error ? ' chat-bubble-error' : '')}>
        {isUser ? message.content : <MarkdownLite text={message.content} />}
      </div>
      {message.recommendation && <RecommendationCard recommendation={message.recommendation} onBookPackage={onBookPackage} />}
      {message.links?.length > 0 && <RelatedLinks links={message.links} catalog={catalog} onNavigate={onTourLink} />}
      {message.sources?.length > 0 && <div className="chat-sources">
        {message.sources.map((source, index) => <span className="chat-source-chip" key={index}>
          <Icon name="fa-book" /> {SOURCE_LABELS[source.source_type] || source.source_type} · {source.category}
        </span>)}
      </div>}
      {!isUser && (message.error ? <button className="chat-retry" type="button" disabled={busy} onClick={() => onRetry(message.id)}>
        <Icon name="fa-redo" /> Retry
      </button> : <div className="chat-response-actions" aria-label="Response actions">
        <button type="button" className="chat-icon" title="Copy response" aria-label="Copy response" onClick={() => onCopy(message.content)}><Icon name="fa-copy" /></button>
        <button type="button" className="chat-icon" title="Helpful" aria-label="Mark response helpful" aria-pressed={message.rating === 'up'} onClick={() => onVote(message.id, 'up')}><Icon name="fa-thumbs-up" /></button>
        <button type="button" className="chat-icon" title="Not helpful" aria-label="Mark response not helpful" aria-pressed={message.rating === 'down'} onClick={() => onVote(message.id, 'down')}><Icon name="fa-thumbs-down" /></button>
        <button type="button" className="chat-icon" title="Regenerate response" aria-label="Regenerate response" disabled={busy} onClick={() => onRetry(message.id)}><Icon name="fa-redo" /></button>
      </div>)}
    </div>
  </article>
}
