export const MAX_CHATS = 24
export const MAX_MESSAGES = 80
const storagePrefix = 'mokshayatra.ai.conversations.v1.'

function storageFor(owner) {
  return owner === 'guest' ? window.sessionStorage : window.localStorage
}

export function readChats(owner) {
  try {
    const data = JSON.parse(storageFor(owner).getItem(storagePrefix + owner))
    const chats = Array.isArray(data?.chats)
      ? data.chats.filter((chat) => typeof chat?.id === 'string' && typeof chat.title === 'string' &&
        Array.isArray(chat.messages) && chat.messages.every((item) =>
          typeof item?.id === 'string' && typeof item.content === 'string' && ['user', 'assistant'].includes(item.role))).slice(0, MAX_CHATS) : []
    return { chats, activeId: chats.some(({ id }) => data.activeId === id) ? data.activeId : null }
  } catch {
    return { chats: [], activeId: null }
  }
}

export function writeChats(owner, data) {
  try {
    const storage = storageFor(owner)
    if (data.chats.length) storage.setItem(storagePrefix + owner, JSON.stringify(data))
    else storage.removeItem(storagePrefix + owner)
    return true
  } catch {
    return false
  }
}

export function historyFor(messages) {
  return messages.filter((message) => !message.error).slice(-6)
    .map(({ role, content }) => ({ role, content: content.slice(0, 1500) }))
}

export function titleFor(text) {
  const chars = Array.from(text.replace(/\s+/g, ' ').trim())
  return chars.length > 46 ? chars.slice(0, 45).join('') + '…' : chars.join('')
}

export const exploreOptions = [
  { id: 'ritual', title: 'Pind Daan & Rituals', mobile: 'Learn about Pind Daan', short: 'Rituals', detail: 'Understand sacred traditions', icon: 'fa-fire', prompt: 'What is Pind Daan in Gaya Ji, and how should my family prepare?' },
  { id: 'destination', title: 'Explore Gaya Ji', mobile: 'Explore sacred destinations', short: 'Destinations', detail: 'Discover sacred destinations', icon: 'fa-map-marker-alt', prompt: 'What are the main sacred destinations to visit in Gaya Ji?' },
  { id: 'travel', title: 'Plan My Journey', mobile: 'Plan my Gaya trip', short: 'Trip Planner', detail: 'Build a personal travel itinerary', icon: 'fa-calendar-alt', prompt: 'Help me plan a two-day visit to Gaya Ji and Bodh Gaya. What should I visit each day?' },
  { id: 'package', title: 'Find My Package', mobile: 'Recommend a package', short: 'Packages', detail: 'Find the right package for you', icon: 'fa-suitcase', prompt: 'Suggest me the best package' },
]

export function followUps(question, reply) {
  if (!question || !reply || reply.error) return []
  const text = question.toLowerCase()
  const place = reply.links?.find(({ to }) => /^\/destinations\/[a-z0-9-]+$/.test(to))?.label
  if (place) return [
    ['Opening hours', `What are the opening hours of ${place}?`],
    ['How to get there', `How do I reach ${place} from Gaya Junction?`],
    ['Nearby destinations', `What other sacred destinations are near ${place}?`],
  ]
  if (/pind\s*daan|श्राद्ध|पिंड|ritual|offering|priest|documents/.test(text)) return [
    ['What should I bring?', 'What documents and items should my family bring for Pind Daan?'],
    ['Package costs', 'What affects the cost of a Pind Daan package?'],
    ['Places to visit', 'What are the sacred destinations for Pind Daan visitors in Gaya Ji?'],
  ]
  if (/trip|gaya|tour|visit|itinerar|journey|destination|hotel|package|घूम|यात्रा/.test(text)) return [
    ['Plan two days', exploreOptions[2].prompt],
    ['Find a package', 'Which travel packages cover both Gaya Ji and Bodh Gaya?'],
    ['Where to stay', 'What accommodation options should I look for near Bodh Gaya?'],
  ].filter(([, prompt]) => prompt !== question)
  return [[exploreOptions[0].title, exploreOptions[0].prompt], [exploreOptions[1].title, exploreOptions[1].prompt]]
}
