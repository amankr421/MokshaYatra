import api from './api'

// Phase 10: the chatbot now goes through the Node backend
// (POST /api/chat, POST /api/recommend), which proxies to the Python AI
// service server-side (backend/services/aiServiceClient.js). Previously
// (Phase 9) this called the Python service directly from the browser —
// that meant the browser needed the AI service's URL/port and CORS had
// to allow the Vite dev server's origin directly. Going through the
// backend means only one origin (this backend) is ever exposed to the
// browser, and auth/rate-limiting can be added to these routes later
// without touching the Python service. Reuses the same `api` axios
// instance (and VITE_API_URL) as bookings/auth — no separate AI service
// URL needed on the client anymore.

export function sendChatMessage(message, history, conversationState, signal) {
  return api
    .post('/api/chat', { message, history, conversation_state: conversationState }, { signal })
    .then((res) => res.data)
}

export function fetchRecommendation(payload) {
  return api.post('/api/recommend', payload).then((res) => res.data)
}
