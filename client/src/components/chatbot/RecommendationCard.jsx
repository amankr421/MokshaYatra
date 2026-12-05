import React from 'react'
import { formatINR } from '../../utils/adminHelpers'

const PACKAGE_COLORS = {
  Silver: '#94a3b8',
  Gold: '#d4af37',
  Platinum: '#8b0000',
}

export default function RecommendationCard({ recommendation, onBookPackage }) {
  const { recommended_package: pkg, probabilities, confidence, totalPrice, travellers } = recommendation
  const sortedProbs = Object.entries(probabilities ?? {}).sort((a, b) => b[1] - a[1])

  return (
    <div className="chat-recommendation-card">
      <div className="chat-recommendation-header">
        <span className="chat-recommendation-badge" style={{ background: PACKAGE_COLORS[pkg] || '#8b0000' }}>
          {pkg}
        </span>
        {typeof confidence === 'number' && (
          <span className="chat-recommendation-confidence">{Math.round(confidence * 100)}% match</span>
        )}
      </div>
      {Number.isFinite(totalPrice) && (
        <p>{formatINR(totalPrice)} for {travellers} {travellers === 1 ? 'traveller' : 'travellers'}</p>
      )}
      {onBookPackage && Object.hasOwn(PACKAGE_COLORS, pkg) && Number.isInteger(travellers) && (
        <button className="chat-package-book" type="button" onClick={() => onBookPackage(pkg, travellers)}>
          Request {pkg}
        </button>
      )}
      <div className="chat-recommendation-bars">
        {sortedProbs.map(([label, value]) => (
          <div className="chat-prob-row" key={label}>
            <span className="chat-prob-label">{label}</span>
            <div className="chat-prob-track">
              <div
                className="chat-prob-fill"
                style={{ width: `${Math.round(value * 100)}%`, background: PACKAGE_COLORS[label] || '#8b0000' }}
              />
            </div>
            <span className="chat-prob-value">{Math.round(value * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}
