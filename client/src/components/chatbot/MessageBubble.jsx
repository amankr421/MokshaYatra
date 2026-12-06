import React from 'react'
import { Link } from 'react-router-dom'
import MarkdownLite from './MarkdownLite'
import RecommendationCard from './RecommendationCard'

const SOURCE_LABELS = {
  knowledge_base: 'Knowledge Base',
  research_paper: 'Research Paper',
}

export default function MessageBubble({ message, onBookPackage, onTourLink }) {
  const isUser = message.role === 'user'

  return (
    <div className={`chat-msg-row ${isUser ? 'chat-msg-user' : 'chat-msg-bot'}`}>
      {!isUser && (
        <div className="chat-avatar chat-avatar-bot">
          <i className="fas fa-om"></i>
        </div>
      )}
      <div className="chat-bubble-col">
        <div className={`chat-bubble ${message.error ? 'chat-bubble-error' : ''}`}>
          <MarkdownLite text={message.content} />
        </div>

        {message.recommendation && <RecommendationCard recommendation={message.recommendation} onBookPackage={onBookPackage} />}
        {message.links?.length > 0 && <div className="chat-tour-links">
          {message.links.map(({ to, label }) => to.startsWith('/')
            ? <Link key={to} to={to} onClick={onTourLink}>{label} ↗</Link>
            : <a key={to} href={to} target="_blank" rel="noreferrer">{label} ↗</a>)}
        </div>}

        {message.sources && message.sources.length > 0 && (
          <div className="chat-sources">
            {message.sources.map((s, i) => (
              <span className="chat-source-chip" key={i} title={`Similarity: ${s.score}`}>
                <i className="fas fa-book"></i> {SOURCE_LABELS[s.source_type] || s.source_type} · {s.category}
              </span>
            ))}
          </div>
        )}

        {message.error && (
          <button className="chat-retry-btn" onClick={message.onRetry}>
            <i className="fas fa-redo"></i> Retry
          </button>
        )}
      </div>
    </div>
  )
}
