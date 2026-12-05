import React from 'react'

// Renders **bold** only — the router's recommendation explanations use
// simple bold markdown (see ai-service/chatbot/router.py
// build_recommendation_explanation). Not a general markdown renderer on
// purpose — avoids pulling in a markdown dependency for one use case.
export default function MarkdownLite({ text }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <strong key={i}>{part.slice(2, -2)}</strong>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  )
}
