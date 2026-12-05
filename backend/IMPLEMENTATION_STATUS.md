# MokshaYatra Transformation — Implementation Status

## Current phase
**Phase 12 — End-to-end testing, done, real automated suites, real bug
found.** Phases 0–3, 5–11 done and confirmed (Phase 4 folded into 2–3).
Not yet started: Phase 13 (build/deploy docs), Phase 14 (final
documentation).

## Phase 12 — End-to-end testing (done)

**44 real automated tests added and passing** (21 backend + 23
frontend), on top of the ai-service's existing `test_rag.py` /
`test_recommender.py` / `test_chatbot_router.py` from earlier phases.

### Backend: 21 Jest + Supertest tests (`backend/npm test`, ~11s)
- Made the app testable first: `server.js` was calling `app.listen()` as
  a side effect of being `require()`d, which would break every Supertest
  test. Fixed with a `require.main === module` guard — real fix, not
  test-only scaffolding.
- **Real production bug found:** an unreachable MongoDB caused every
  affected request to hang for ~10 seconds (Mongoose's default
  `bufferTimeoutMS`) before failing — a genuine production robustness gap
  (slow, resource-consuming failures during a real DB outage), not just
  a test-environment annoyance. Fixed in `config/db.js` with explicit
  timeouts. Measured effect: the full suite went from timing out to
  running in 11 seconds.
- Coverage: health/404/security-headers (4), booking validation +
  admin-auth-gate ordering (6), auth validation + the Phase 11 NoSQL
  injection fix re-verified as a permanent test (8), rate-limiting's
  429 (1, isolated in its own file for a clean limiter), AI-proxy
  graceful-503-when-down (2, re-verifying Phase 10's error handling as a
  permanent regression test).
- Honest limit: no real MongoDB reachable here, so actual successful
  reads/writes (a real `201` booking, a real correct-password login)
  aren't covered — only validation, auth-gate ordering, and
  graceful-failure paths are. Full detail in `backend/README.md`.

### Frontend: 23 Vitest + React Testing Library tests (`client/npm test`, ~14s)
- `ProtectedRoute` (3): loading/redirect/render-children states.
- `Login` (4): renders, successful login navigates, failed login toasts
  without navigating, password-visibility toggle.
- `Register` (4): password-mismatch inline error, weak/strong strength
  indicator, valid submission calls `register()`.
  **Real finding, not a bug but worth knowing:** the "must agree to
  terms" check in `handleSubmit()`'s JS is actually unreachable in
  practice — the checkbox's native HTML `required` attribute blocks
  submission via the browser's Constraint Validation API before React's
  `onSubmit` ever fires. End-user behavior is still correct either way,
  but that specific toast will never actually show.
- `ChatWidget` (5) — the most valuable set: open/close + welcome message,
  full send→receive with source chips rendering, recommendation card
  rendering (including confirming `**bold**` markdown becomes real
  `<strong>`, not literal asterisks), error+working-retry, and
  clear-conversation. This exercises the real `aiService.js` contract
  shape end-to-end from the UI side (mocked at the network boundary).
- `AdminLogin` (2): success navigates, failure shows the real backend
  error message inline.
- `Packages` (2), `Navbar` (3): rendering + auth-state-dependent display
  + booking-trigger wiring.
- Honest limit: **no real browser in this sandbox** — visual
  appearance, actual mobile responsiveness, and real network calls
  against a live backend/AI service are not covered by these tests
  (everything network-related is mocked at the service-function
  boundary). These tests prove component *logic* is correct, not that it
  *looks* right. Full detail in `client/README.md`.

### AI service: existing test files re-confirmed passing after all
changes (`test_rag.py`, `test_recommender.py`, `test_chatbot_router.py`)
— no changes needed here this phase, already covered in Phases 6–8.

## Phase 11 — Security audit (done)
- Re-scanned the entire current codebase for secrets (AWS/Google key
  patterns, embedded Mongo credentials, private key blocks, generic
  password/secret/token literals) — nothing new found beyond the 2 leaks
  already fixed in Phase 0/2.
- **Real gap found & fixed: NoSQL injection.** `email`/`password` from
  `req.body` flow into Mongoose queries; the classic
  `{"email":{"$gt":""}}` bypass payload was already failing safely, but
  only *by accident* (a downstream `.toLowerCase()` call throws on
  non-strings — fragile, could silently break if that code changes).
  Added explicit `middleware/validateStringFields.js`, tested: same
  payload now gets an intentional `400`, not an incidental `500`.
- **Real gap found & fixed: no rate limiting on auth.** Added
  `express-rate-limit` (10/15min on auth routes, 20/min on the AI proxy
  routes). Tested for real: 12 rapid login attempts against a running
  server — attempts 10–12 correctly got `429`.
- **Real gap found & fixed: no security headers.** Added `helmet()`,
  confirmed via `curl -I` that `X-Content-Type-Options`,
  `X-Frame-Options`, `Strict-Transport-Security` etc. are now present.
- **Real gap found & fixed: weak `JWT_SECRET` wouldn't be caught until
  first use.** Added a boot-time check — refuses to start if the secret
  is missing, under 32 chars, or literally equal to the `.env.example`
  placeholder (a length-only check wouldn't catch someone copy-pasting
  the example, since it's 32+ chars). Tested all three failure cases plus
  the success case for real.
- Explicit `100kb` body size limit (was previously an unstated default).
- Checked and confirmed already fine: password hashes never leak in API
  responses, `seedAdmin.js` never logs the password, no admin
  self-registration, zero XSS-prone patterns in the client, zero
  command-injection surface in the AI service, Pydantic strictly
  validates `/api/recommend` input types, AI service CORS already an
  explicit allowlist (from Phase 9).
- Explicitly NOT done, flagged rather than silently skipped: no CI-based
  dependency scanning, no HTTPS/TLS setup (deployment concern, Phase 13),
  no CSRF protection (lower priority — token-based auth, not
  cookie-session-based), no password reset flow (original didn't have one
  either). Full detail in `backend/README.md`.

## Phase 10 — Integration (done)
- **Design decision made:** Node backend now proxies to the Python AI
  service (`POST /api/chat`, `POST /api/recommend` — new
  `services/aiServiceClient.js`, `controllers/aiController.js`,
  `routes/ai.js`), rather than the client calling the AI service
  directly (how Phase 9 left it). Client's `aiService.js` rewritten to
  go through the Node backend, same as bookings/auth — the separate
  `VITE_AI_SERVICE_URL` client env var is gone.
- Proxy translates AI-service-down into a clean `503` (not a crash/hang),
  and relays the AI service's own error responses as-is rather than
  flattening everything to `500`.
- **This was the first phase where all three services could actually run
  together in this sandbox** (curl → Node → Python), verified for real:
  `/api/chat` (both information and recommendation intents) → 200 with
  correct shape; `/api/recommend` → 200 with a **real** prediction from
  the actual trained Phase 7 model (this leg needed no network, so it's
  not mocked); AI service stopped → both routes correctly return `503`;
  CORS preflight from the Vite origin to the new Node routes → confirmed
  working. Full trace in `backend/README.md`.
- Still uses the Phase 6/8 throwaway fake-embedder index + mocked Gemini
  response for the RAG leg specifically (same documented limitation as
  every phase touching RAG) — the ML leg (`/api/recommend`) is fully real.

## Phase 9 — Chatbot UI (done)
- Floating "MokshaYatra AI" button + chat panel
  (`client/src/components/chatbot/`), styled with the existing site's
  theme CSS variables — not a new design system, per the project's
  "chatbot UI must visually match the existing site" requirement.
  `ChatWidget`, `MessageBubble`, `RecommendationCard`, `MarkdownLite`
  (bold-only, deliberately not a full markdown dep). Loading/typing
  indicator, per-message error+retry, clear-conversation, auto-scroll,
  mobile-responsive (full-screen panel under 480px).
- `services/aiService.js`: calls the Python AI service **directly**
  (not through the Node backend — that's an open Phase 10 decision).
  Round-trips `conversation_state` every turn per the Phase 8 router's
  stateless design.
- **Real bug caught and fixed:** AI service's CORS only allowed the Node
  backend's origin, but the widget calls it directly from the Vite dev
  server (a different origin) — would have been silently blocked by the
  browser. Caught by actually booting the real FastAPI service and
  sending a real CORS preflight `OPTIONS` request with
  `Origin: http://localhost:5173` via curl — confirmed rejected, fixed
  `ai-service/app.py`'s `allow_origins`, re-tested and confirmed the fix
  (`access-control-allow-origin` header now present in the response).
- **What's verified vs. not:** the CORS fix and the request/response
  contract shape were verified live against a running server. Full
  visual appearance, mobile UX, and actual chat replies (which need the
  same real embedding model missing since Phase 6) were **not**
  verified — no browser available in this sandbox. Flagged explicitly in
  `client/README.md` with what to check before trusting it.

## Phase 8 — AI router (done, fully tested, real bug caught and fixed)
- `chatbot/slots.py` + `chatbot/router.py`: keyword/regex-based intent
  classification (information → RAG vs. recommendation → ML), and a
  stateless multi-turn slot-filling conversation for the 18 ML input
  fields — `POST /api/chat` now takes/returns `conversation_state`,
  which the client must round-trip each turn (this service holds no
  server-side session).
- **Fully testable without network access** — unlike Phase 6, intent
  classification and slot extraction don't need an LLM call, and the
  final prediction uses the already-local Phase 7 model.
  `test_chatbot_router.py` runs for real and passes:
  - Intent classification (5 information + 4 recommendation queries, all
    correctly classified).
  - A complete 18-turn conversation ending in a real model prediction.
  - Mid-conversation cancel.
  - **A regression test for a real bug caught and fixed during
    development**, not hypothetical: `comfort_level`,
    `luxury_preference`, and `booking_urgency` all share the same
    Low/Medium/High vocabulary. The first implementation re-scanned the
    whole message for every field on every turn, so answering "High" for
    `comfort_level` silently also filled `luxury_preference=High`. Fixed
    by restricting the broad multi-field scan to only the opening
    message and using field-specific parsing for every subsequent
    answer. Full before/after trace and root-cause explanation in
    `ai-service/README.md`.
- Honest, stated limitation: this is keyword/regex-based slot filling,
  not a real NLU/LLM classifier — works for the phrasings tested, will
  miss more free-form input like "maybe around twenty thousand or so".
- Not yet connected to the Node/Express backend or a chatbot UI — that's
  Phase 9 (UI) and Phase 10 (integration).

## Phase 7 — ML package recommender (done, genuinely tested)
- Unlike Phase 6 (RAG), this phase needed **no external network access**
  — pandas + scikit-learn on the local CSV — so it was **actually run,
  not just plumbing-tested**. Real training, real metrics, real saved
  model.
- `ml/train_recommender.py`: loads the CSV with `keep_default_na=False`
  (the literal `"None"` in `meal_preference` is a real category, 368/2000
  rows — confirmed handled correctly), excludes `customer_id`, 80/20
  stratified split, compares Logistic Regression / Decision Tree /
  Random Forest / Gradient Boosting via 5-fold stratified CV (macro F1),
  selects the best, saves pipeline+model to
  `models/package_recommendation_model.joblib`, full metrics to
  `models/package_recommendation_report.json`.
- **Real result:** Logistic Regression won (CV macro F1 = 0.917, test
  accuracy = 0.893, test macro F1 = 0.893) — beat all three tree-based
  ensembles. Silver is cleanly separated (97.7% precision); most
  confusion is between adjacent Gold/Platinum tiers. Full comparison
  table and confusion matrix in `ai-service/README.md` and
  `models/package_recommendation_report.json`.
- `ml/recommender.py`: loads the saved model, exposes `.predict(payload)`.
- `POST /api/recommend` added to `app.py`, contract matches the brief's
  example exactly (`recommended_package`, `probabilities`, `confidence`).
- `test_recommender.py`: the 3 required low/medium/high budget scenarios,
  run for real against the real model — Silver/100% confidence,
  Gold/93.5%, Platinum/100%, all as expected. Also verified 422 on a
  missing required field.
- Both `package_recommendation_model.joblib` and
  `package_recommendation_report.json` are real trained artifacts and are
  shipped in this delivery (unlike the RAG index, which was deliberately
  *not* shipped since it was only ever built with a fake embedder here).

## Phase 6 — RAG chatbot backend (done)
- New `ai-service/` (Python + FastAPI): `rag/loaders.py` (CSV → 417
  atomic Q&A documents, PDF → 5 overlapping ~800-word chunks via `pypdf`),
  `rag/embeddings.py` (wraps `paraphrase-multilingual-MiniLM-L12-v2`),
  `rag/prompt.py` + `rag/gemini_client.py` (grounded prompt + `google-genai`
  SDK call, `GOOGLE_API_KEY` from env only), `build_index.py` (builds
  `faiss.IndexFlatIP` over L2-normalized embeddings = cosine similarity,
  persists to `models/`), `retriever.py` (similarity search +
  out-of-domain threshold gate), `app.py` (`GET /health`,
  `GET /api/categories`, `POST /api/chat`).
- **Sandbox network constraints hit and worked around:** this environment
  has no outbound access to `huggingface.co` (needed to download the
  embedding model) or `generativelanguage.googleapis.com` (Gemini) —
  confirmed both return `403` at the egress layer. Also hit a **disk
  space wall** installing `sentence-transformers` (pulls in full
  GPU-enabled `torch` + CUDA libraries, several GB) — freed space by
  removing the unused CUDA packages after `google-genai`/`faiss-cpu`/etc
  installed fine on their own.
- **What was actually tested, honestly:** real CSV/PDF loading (confirmed
  417 + 5 = 422 documents, readable extracted text). Full `/health`,
  `/api/categories`, `/api/chat` request/response plumbing — including
  the out-of-domain rejection path, 400 on empty message, 422 on
  malformed body — verified end-to-end using a **fake deterministic
  (word-hash) embedder** and a **mocked Gemini response** standing in for
  the real model/API, since neither was reachable here. This proves the
  code *runs correctly*; it does **not** prove retrieval *quality* — that
  needs the real model, which only the user's environment can download.
- `SIMILARITY_THRESHOLD=0.35` is a reasonable starting guess, not an
  empirically tuned value — flagged clearly in `ai-service/README.md`
  with instructions to re-tune it after building the real index.
- Not yet wired into the Node/Express backend (`AI_SERVICE_URL` — that's
  Phase 10) or into a chatbot UI (Phase 9).
- **User's required next step before this is usable:** `pip install -r
  requirements.txt`, add a real `GOOGLE_API_KEY` to `.env`, run
  `python build_index.py` (downloads the real model, needs a few minutes
  + real internet), then `python test_rag.py` to run the 5 required test
  queries against the real pipeline and sanity-check the answers/rejection
  by hand.

## Phase 5 — Admin dashboard migration (done)
- Migrated the full `admin/admin-dashboard.html` (1770 lines: 844-line
  inline `<style>` block + ~580-line inline `<script>`) into componentized
  React: `Sidebar`, `TopBar`, `StatsGrid`, `BookingsTable` (handles all
  three original row variants — recent/all/payments), `BookingDetailModal`,
  `EmptyStateSection`, orchestrated by `pages/admin/AdminDashboard.jsx`.
  `utils/adminHelpers.js` ports the original's status/formatting/CSV logic
  1:1.
- **CSS scoping:** the original's inline styles included an unscoped
  `* { margin:0; padding:0; box-sizing:border-box }` — fine as a
  standalone HTML page, but would have clobbered the entire SPA's spacing
  the moment anyone visited `/admin/dashboard`, since Vite doesn't unload
  CSS on route change. Used `postcss-prefix-selector` to mechanically
  scope every rule (incl. the two `@media` blocks) under
  `.admin-dashboard-page`, rather than hand-rewriting 844 lines — verified
  the built CSS bundle has zero unscoped `* {` rules.
- Data source: `GET /api/bookings/all`, now via the Phase 3 JWT-protected
  endpoint (`ProtectedAdminRoute` + `AdminAuthContext`, already built in
  Phase 3) instead of the original's unauthenticated fetch.
- **Preserved faithfully, including a real limitation from the original:**
  Approve/Reject payment actions are **local-only** — they mutate React
  state and show an alert, exactly like the original (which also never
  called a backend update endpoint). This is not something this migration
  introduced; a real `PATCH /api/bookings/:id` for status changes doesn't
  exist yet on either side. WhatsApp deep-link and CSV export ported
  as-is.
- **Known regression, flagged (not silently fixed):** the original's
  filter buttons (All/Pending/Approved, All/Today/Week/Month, etc.) were
  already non-functional in the source — `filterBookings()` ignored its
  own `filter` argument and just re-rendered the same list. The buttons
  are present here for visual parity but I didn't reproduce the original's
  fake "toggle active class" behavior either, so they don't even look
  clickable now. Real filtering would be a small, welcome addition if
  wanted — not implemented here to avoid inventing business rules the
  original didn't have. Search (dashboard section only, matching the
  original) does work.
- Verified: production build succeeds cleanly (130 modules); manually
  traced every component's column/prop count against the three original
  row-render functions to confirm table structure matches.

## Phase 3 — Authentication (done)
- Backend: `models/User.js` (bcrypt), `middleware/auth.js` (JWT
  sign/verify + role check), `POST /api/auth/register`,
  `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/admin/login`
  (checks the existing `Admin` model), `scripts/seedAdmin.js` (provisions
  the first admin from `.env` — no admin self-registration by design).
  `GET /api/bookings/all` is now actually protected (closes the Phase 2
  `TODO(Phase 3)`).
- Client: `AuthContext` rewritten to call the real backend (JWT in
  localStorage) instead of the original's localStorage-only fake auth —
  same UI, same forms, nothing visually changed. Added `AdminAuthContext`,
  `ProtectedRoute` (`/dashboard`), `ProtectedAdminRoute`
  (`/admin/dashboard`). `AdminLogin` now actually calls
  `POST /api/admin/login`. Added a **minimal** `/admin/dashboard` page
  (plain table of bookings) — this is NOT the real admin panel migration
  (that's still Phase 5), it exists only to prove the auth chain works
  end-to-end from login through to a protected API call.
- Testing: could not test against a real MongoDB instance — this sandbox
  has no network access to MongoDB Atlas or to `fastdl.mongodb.org`
  (tried spinning up `mongodb-memory-server` for local integration
  testing; the binary download was blocked, so that dependency was
  removed again). What *was* verified: all files syntax-check; server
  boots against an unreachable Mongo URI without crashing;
  `GET /api/bookings/all` correctly returns 401 (no token), 401 (garbage
  token), 403 (valid non-admin token), and passes the auth gate before
  failing at the DB layer (500) with a valid admin token — confirming the
  middleware ordering is correct even though the DB itself isn't reachable
  here. **User must run `node test-connection.js`, `npm run seed:admin`,
  and a real register→login→admin-login→bookings walkthrough against their
  actual (rotated) Atlas cluster before trusting this in production.**

## Phase 1 update
User confirmed the CSS full-width bug is fixed (root cause: React's `#root`
div had no explicit `width: 100%`, so fixed-position elements like the
navbar spanned the viewport while normal-flow sections didn't — fixed with
`client/src/styles/_reset.css`, imported first).

## Phase 2 — MERN backend restructure (done)
- Restructured `backend/` into `config/`, `controllers/`, `middleware/`,
  `models/` (unchanged), `routes/`, `services/` (reserved, empty for now).
- **Critical security finding, fixed:** `backend/test-connection.js` had a
  real MongoDB Atlas username+password hardcoded in plaintext. Rewritten to
  read from `.env`. Combined with the earlier leaked `.env` finding from
  Phase 0 — **both sets of credentials must be rotated in Atlas**, this
  wasn't just a config hygiene issue.
- `server.js` cleaned up: centralized error handling (`middleware/errorHandler.js`
  — Mongoose validation errors → 400 with real field messages, duplicate
  key → 409, everything else → generic 500 with no leaked internals),
  `middleware/asyncHandler.js` wrapping, `GET /health` added, removed the
  original's stray `/test-db` debug route that allowed anyone to insert
  arbitrary documents.
- Booking logic preserved exactly (same schema, same endpoints
  `POST /api/bookings`, `GET /api/bookings/all`), moved into
  `controllers/bookingController.js`. Added `GET /api/bookings/:bookingId`
  (additive, for the client dashboard).
- `npm audit`: 13 vulnerabilities → 0. Removed unused `nodemailer` dep,
  bumped `nodemon` to v3 (dev-only, breaking but safe).
- Verified: syntax-checked every file, booted the server against an
  unreachable Mongo URI, confirmed `/`, `/health`, 404 handling, and both
  the validation-error (400) and DB-failure (500) paths of
  `POST /api/bookings` all work correctly. **Not tested against a real
  Atlas cluster** — no outbound network access to MongoDB from this
  sandbox. User should run `node test-connection.js` against their
  (rotated) Atlas URI before trusting this in production.
- `GET /api/bookings/all` still has **no auth guard** — flagged with a
  `TODO(Phase 3)` in code, deliberately not implemented yet since it needs
  `POST /api/admin/login` (Phase 3) to exist first.

## Phase 0 — Inspection (done)
- Original site: `mokshayatra-website/` — plain HTML/CSS/JS, `index.html`
  (723 lines), `login.html`, `register.html`, `dashboard.html` (**empty,
  0 bytes** — no original markup to preserve there), `admin/admin-login.html`,
  `admin/admin-dashboard.html` (1770 lines, not yet migrated).
- Existing backend: `mokshayatra-website/backend/` — Express + Mongoose.
  `server.js`, `models/Admin.js` (bcrypt hashing, looks correct),
  `models/Booking.js`, `routes/booking.js` (POST create + GET all, **no
  auth guard on GET /all**, no login route despite Admin model existing).
- **Security finding:** `backend/.env` was present in the zip and tracked in
  `.git` (real `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`).
  Treat these as compromised — rotate them and add `.env` to `.gitignore`
  before pushing to the linked public GitHub repo, and check whether it's
  already in that repo's history.
- Datasets verified: `MokshaYatra_Gaya_Knowledge_Cleaned.csv` (417 rows,
  `ID,Category,Question,Answer,Source`); `MokshaYatra_Package_Recommendation_2000_FINAL.csv`
  (2000 rows, 20 cols, target `Silver 680/Gold 660/Platinum 660`,
  `meal_preference` really does contain literal `"None"` as a valid
  category — must read with `keep_default_na=False`).

## Phase 1 — React/Vite migration (in progress)

### Completed
- `client/` scaffolded with Vite + React + react-router-dom + axios.
- All 16 original CSS files copied byte-for-byte into `client/src/styles/`
  and imported in the same cascade order as the original `index.html`.
- All original assets (`images/`, `audio/`, the hero video) copied into
  `client/public/assets/` at the same relative paths.
- Layout: `Navbar` (scroll-spy active link, mobile hamburger, sticky-on-scroll,
  sign-in/user-menu matching `navbar.js`), `Footer`, `BackToTop`, `Loader`,
  toast system (`ToastContext`) — all matching original behavior/markup.
- Home page fully componentized and ported section-by-section from the
  original `index.html`: Hero, About, Packages, RitualImportance, History,
  Celebrity (auto-scrolling carousel), Gallery (auto-scrolling slider, all
  29 images), Testimonials, Contact (client-side validated form), MapSection
  (Google Maps embed + its scoped styles ported to `map-section.css`).
- Booking flow (`BookingContext` + `BookingFlow`) faithfully ported from
  `booking-flow.js`: plan selection → booking details form → manual UPI
  payment step → success/receipt, using the **same** computed fields
  (`bookingId = "MY" + Date.now()`, `totalAmount = basePrice × peopleCount`,
  `payment.type` full/advance, `remainingAmount`, same UPI id) and posting to
  the existing `POST /api/bookings` endpoint.
- Auth (`AuthContext`): ported the original's **client-side-only**
  localStorage auth (same keys: `mokshayatra_users`, `mokshayatra_current_user`)
  so behavior matches exactly pending Phase 3's real backend auth. Login and
  Register pages ported from `login.html` / `register.html` (password
  strength meter, show/hide toggles, confirm-password validation).
- `admin/admin-login.html` ported to `AdminLogin.jsx` (reuses `admin.css`).
  Submit currently shows "not wired to backend yet" since no
  `/api/admin/login` route exists server-side.
- `npm run build` succeeds cleanly (117 modules, no errors).

### Deliberately not done in this pass (flagged, not silently skipped)
- **`admin/admin-dashboard.html` (1770 lines)** — not migrated yet. Too large
  for this pass; needs its own dedicated session.
- **`dashboard.html`** — original file was empty; built a minimal placeholder
  dashboard instead of "porting" nonexistent markup. Needs a real design
  pass once real backend data (booking history) exists.
- Dev-server visual verification: attempted to run `npm run dev` and check
  in-browser, but the background process didn't persist across tool calls in
  this environment — **only verified via successful production build**, not
  a rendered screenshot. Recommend running `npm run dev` locally and
  eyeballing it against the original before merging.
- Hash-link navigation cross-page (e.g. clicking "Packages" from `/dashboard`)
  navigates to `/#packages` but doesn't auto-scroll to the section on load —
  minor gap, not present in original since it was a single HTML page.

## Next steps (not started)
1. Fix the leaked `.env` (rotate credentials, `.gitignore`).
2. Finish backend: add `/api/admin/login`, protect `GET /api/bookings/all`
   with admin auth middleware.
3. Migrate `admin-dashboard.html` → React admin pages.
4. Phase 3: replace localStorage auth with real JWT-based backend auth
   (keeping the same UI).
5. Phase 6 (RAG) / Phase 7 (ML) / Phase 8 (chatbot) — not started.

## Files created this session
- `client/` — full Vite React app (see file tree in the delivered zip).
- `IMPLEMENTATION_STATUS.md` (this file).

## Files modified
- None outside `client/` — original `mokshayatra-website/` left untouched
  and read-only per the brief's data-protection rules.
