# MokshaYatra — React/Vite Client (Phase 1 migration)

This is the React + Vite migration of the original `mokshayatra-website/`
HTML/CSS/JS site. The visual design, CSS, assets, and business logic are
preserved as closely as possible — see `IMPLEMENTATION_STATUS.md` in the
project root for what's done and what's next.

## Run locally

```bash
npm install
npm run dev
```

By default the booking flow talks to the original Express/MongoDB backend
at `http://localhost:3000`. The AI chatbot (Phase 9) talks directly to the
Python AI service at `http://localhost:8000`. Copy `.env.example` to
`.env` to change either (`VITE_API_URL`, `VITE_AI_SERVICE_URL`).

## Build

```bash
npm run build
```

## Test

```bash
npm test
```

Runs 23 tests across 7 files using Vitest + React Testing Library +
jsdom — see Phase 12 in `IMPLEMENTATION_STATUS.md` for full detail on
what's covered and what a real browser would still be needed to verify.

## Phase 9 — Chatbot UI (done)

Floating "MokshaYatra AI" button (bottom-right), opens a chat panel styled
with the site's existing theme variables (`--primary`/`--secondary`/
`--accent` from `style.css` — gold/maroon/cream, Poppins font), not a new
design system.

- `components/chatbot/ChatWidget.jsx` — panel open/close, message list,
  input, loading/typing indicator, error + retry (per-message, doesn't
  lose the rest of the conversation), clear-conversation button,
  auto-scroll to newest message.
- `components/chatbot/MessageBubble.jsx` — renders user/assistant
  messages, RAG source chips, and recommendation cards.
- `components/chatbot/RecommendationCard.jsx` — package badge +
  probability bars + confidence, from the Phase 8 `/api/chat` response's
  `recommendation` field.
- `components/chatbot/MarkdownLite.jsx` — renders `**bold**` only (the
  router's recommendation explanations use it) — deliberately not a full
  markdown parser dependency for one use case.
- `services/aiService.js` — **Phase 10 update: now calls the Node
  backend** (`VITE_API_URL`, same as bookings/auth), which proxies to the
  Python AI service server-side. Phase 9 originally had this calling the
  AI service directly (`VITE_AI_SERVICE_URL`) — that env var and the
  separate axios instance are gone now; one backend origin is all the
  client needs to know about.
- Sends/receives `conversation_state` every turn exactly as the AI
  service's stateless router expects (see `ai-service/chatbot/router.py`)
  — the client holds conversation state, not the server.
- Mounted in `SiteLayout` (visible on the public site + `/dashboard`, not
  on `/login`, `/register`, or the admin pages — same scope as the
  existing `BookingFlow`).

**Real bug caught and fixed while wiring this up:** the AI service's CORS
config only allowed the Node backend's origin
(`NODE_BACKEND_URL`/`localhost:3000`) — but this widget calls the AI
service directly from the Vite dev server (`localhost:5173`), which would
have been silently blocked by the browser's CORS policy. Caught by
actually booting the real AI service and sending a real CORS preflight
`OPTIONS` request with `Origin: http://localhost:5173` — got rejected,
confirmed the bug, fixed `ai-service/app.py`'s `allow_origins` to include
both origins by default (configurable via `ALLOWED_ORIGINS`), then
re-tested and confirmed the preflight now succeeds
(`access-control-allow-origin: http://localhost:5173` in the response).

**Not verified: full visual appearance and actual RAG replies in a real
browser.** This sandbox has no browser to screenshot. What *was* verified
live: booted the real FastAPI service, sent a real HTTP `OPTIONS`
preflight and a real `POST /api/chat` from `curl` impersonating the
`localhost:5173` origin, confirmed CORS headers are correct. The actual
chat reply itself still hit the same "no `sentence-transformers` in this
sandbox" wall as Phase 6 — expected, already documented, not a new issue.
`npm run build` succeeds cleanly (136 modules). **Please actually open
this in a browser against a running `ai-service` (with a real index built)
before trusting the visual design/UX** — check mobile responsiveness, the
typing indicator, and that Hindi/Hinglish text renders correctly.
