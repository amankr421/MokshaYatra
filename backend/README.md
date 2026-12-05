# MokshaYatra — Backend (Phase 2: MERN restructure)

Express + MongoDB (Mongoose) API for the booking system, restructured into
`config/`, `controllers/`, `middleware/`, `models/`, `routes/`, `services/`.

## ⚠️ Before you do anything else

Two real credentials were found leaked in the original project and must be
rotated in MongoDB Atlas (and anywhere else they were reused) — do this
first, independent of anything below:

1. `backend/.env` was tracked in git with a real `MONGODB_URI`, `JWT_SECRET`,
   `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
2. `backend/test-connection.js` had a **real Atlas username and password
   hardcoded in plaintext** in the file itself.

Both have been fixed in this delivery (`.env` is gitignored and not shipped;
`test-connection.js` now reads from `.env`), but the *credentials themselves*
were exposed and should be treated as compromised regardless.

## Setup

```bash
npm install
cp .env.example .env   # fill in your (rotated) MongoDB URI, JWT secret, etc.
npm run dev             # nodemon, auto-restarts
# or
npm start
```

Sanity-check your connection string independently:
```bash
node test-connection.js
```

Run the automated test suite (21 tests, no real MongoDB needed — see
Phase 12 below for what that does and doesn't prove):
```bash
npm test
```

## What changed from the original backend

- `server.js` slimmed down: CORS/JSON middleware, DB connect, routes,
  centralized 404 + error handler. Removed the stray `/test-db` debug route
  that let anyone insert arbitrary documents.
- Route handlers moved out of `routes/booking.js` into
  `controllers/bookingController.js`; routes are now thin.
- `middleware/asyncHandler.js` wraps async controllers so thrown errors
  reach the error handler instead of crashing the process.
- `middleware/errorHandler.js`: Mongoose validation errors now return `400`
  with the actual missing/invalid fields (previously a blanket `500` for
  everything, including bad client input). Duplicate key errors return `409`.
  Unexpected errors return a generic `500` message — no stack traces or
  internals leak to the client.
- Added `GET /health` (uptime check, no DB dependency) alongside the
  existing `GET /` root route — same convention Phase 6 (RAG service) will use.
- Added `GET /api/bookings/:bookingId` (single-booking lookup — used by the
  client dashboard's "My Bookings", additive, doesn't change existing routes).
- `npm audit`: fixed all reported vulnerabilities (was 13, now 0). Removed
  the unused `nodemailer` dependency (nothing in the codebase used it —
  re-add it when the "automated email confirmation" feature mentioned in
  the research paper is actually built).

## Phase 3 — Authentication (added)

- `models/User.js` — new collection for real (non-admin) accounts, bcrypt-hashed
  passwords, same fields the original Register form collected
  (firstName, lastName, email, phone, password).
- `middleware/auth.js` — stateless JWT verification (`requireAuth`) and
  role check (`requireAdmin`), 7-day tokens.
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
  (Bearer token) — used by the client's `AuthContext` (replaces the
  original's localStorage-only auth).
- `POST /api/admin/login` — checks against the existing `Admin` model.
  **There's deliberately no admin self-registration endpoint** — admins
  are provisioned via `npm run seed:admin`, which reads `ADMIN_EMAIL` /
  `ADMIN_PASSWORD` / `ADMIN_NAME` from `.env` and creates (or updates the
  password of) that admin account. Run this once after setting up `.env`.
- **`GET /api/bookings/all` is now protected** (`requireAuth` +
  `requireAdmin`) — the Phase 2 `TODO(Phase 3)` is closed.

## Phase 10 — Integration (done, real 3-service test passed)

`POST /api/chat` and `POST /api/recommend` added — thin proxies to the
Python AI service (`services/aiServiceClient.js`, `controllers/aiController.js`,
`routes/ai.js`). Not behind `requireAuth` — the chatbot should be usable
by visitors who haven't logged in, same as the original site's chat
widget would be.

**Design decision made here:** the client now goes through this backend
instead of calling the AI service directly (which is how Phase 9 left
it). Rationale: only one origin (this backend) is ever exposed to the
browser instead of two; auth/rate-limiting can be added to these routes
later without touching the Python service; and the AI service's URL/port
never needs to be known client-side.

**Error handling:** if the AI service is down/unreachable, the proxy
returns a clean `503` with a user-facing message instead of a raw
connection-refused error or a hang. If the AI service responds with its
own error status (e.g. `400`/`422`/`503`), that status and body are
relayed as-is rather than being flattened into a generic `500`.

**Genuinely tested, not just written** — this was the first phase where
three separate services (curl → Node → Python) could actually be run
together in this sandbox (using the same throwaway fake-embedder index
and mocked Gemini response from Phase 6/8 testing, since the real model
still isn't downloadable here):
- `POST /api/chat` (info intent) → real 200 with the mocked-but-real-shaped answer, sources, confidence.
- `POST /api/chat` (recommendation intent) → real 200, correctly asks the first slot-filling question.
- `POST /api/recommend` → real 200 with a **real** ML prediction from the
  actual trained Phase 7 model (not mocked — this part needed no network).
- AI service stopped → `POST /api/chat` and `POST /api/recommend` both
  correctly return `503` with the friendly message, not a crash or hang.
- CORS preflight from the Vite dev server's origin to the new
  `/api/chat` route → confirmed `Access-Control-Allow-Origin` present.

## Phase 11 — Security audit (done, real fixes, real tests)

Systematic re-scan on top of the two leaks already found opportunistically
in Phase 0/2. All of the following were actually tested against a running
server, not just written:

**Re-scan for secrets:** grepped the entire current codebase (client,
backend, ai-service) for AWS keys, Google API key patterns, MongoDB
connection strings with embedded credentials, private key blocks, and
generic `password/secret/key/token = "..."` literals. Also checked every
`.gitignore` excludes `.env`. **Nothing new found** — clean.

**NoSQL injection — real gap found and fixed.** `req.body.email` flows
into `User.findOne({ email })` in `authController.js`/`adminController.js`.
Tested sending `{"email": {"$gt": ""}, "password": {"$gt": ""}}` (the
classic Mongo auth-bypass payload): it was already failing safely
(500, no bypass) but only *by accident* — a downstream `.toLowerCase()`
call happens to throw on a non-string. That's fragile: refactor the code
later without realizing it, and the protection silently disappears. Added
explicit `middleware/validateStringFields.js` that rejects non-string
`email`/`password`/etc. with a clean `400` before any query is built.
Re-tested: same payload now returns `400 {"message":"email must be a
string"}` instead of an incidental `500`.

**No rate limiting on auth endpoints — real gap found and fixed.**
Nothing stopped unlimited login attempts. Added `express-rate-limit`
(`middleware/rateLimiters.js`): 10 requests/15 min on
`/api/auth/*`+`/api/admin/login`, 20/min on the `/api/chat`+`/api/recommend`
AI proxy routes. **Tested for real**: fired 12 rapid login attempts at a
running server — attempts 1–9 got through (to the expected DB-connection
500 in this sandbox), attempts 10–12 correctly got `429`.

**No security headers — fixed.** Added `helmet()`. Tested for real:
`curl -I /health` now shows `X-Content-Type-Options`, `X-Frame-Options`,
`Strict-Transport-Security`, `X-DNS-Prefetch-Control`.

**Weak/missing JWT_SECRET wouldn't be caught until first use — fixed.**
Added a boot-time check: refuses to start if `JWT_SECRET` is unset, under
32 characters, *or* still equal to the literal placeholder value from
`.env.example` (a length check alone wouldn't catch someone copy-pasting
the example verbatim, since it happens to be 32+ characters). Tested all
three cases for real: weak secret → process exits with code 1 and a clear
message; the placeholder string specifically → same; a real random
32+ char secret → boots normally.

**Explicit request body size limit** (`express.json({ limit: '100kb' })`)
— was previously using Express's default, now explicit and documented.

**Checked and found already OK, no change needed:**
- Password hashes never appear in API responses (`User.toSafeObject()` /
  Admin queries both exclude them by construction).
- `scripts/seedAdmin.js` never logs `ADMIN_PASSWORD`.
- No admin self-registration endpoint (unchanged from Phase 3 design).
- Client (`client/src`) has zero `dangerouslySetInnerHTML`/`eval`/`new
  Function` usage — no obvious XSS injection points.
- `ai-service`: zero `subprocess`/`os.system`/`eval`/`exec`/`pickle.loads`
  usage — no command-injection surface. Pydantic strictly validates
  `POST /api/recommend`'s input types (tested: a string where an int was
  expected → clean `422`, not a silent coercion or crash).
- `ai-service`'s CORS already used an explicit origin allowlist, not a
  wildcard (fixed in Phase 9).

**Not done — flagged, not silently skipped:**
- No automated dependency vulnerability scanning set up as an ongoing
  process (Phase 2's `npm audit fix` was a one-time pass, not CI).
- No HTTPS/TLS setup — that's a deployment-time concern (Phase 13), not
  application code.
- No CSRF protection — lower priority here since the API is
  token-based (`Authorization: Bearer`) rather than cookie-session-based,
  which is inherently less CSRF-exposed, but worth revisiting if cookies
  are ever introduced.
- Password reset flow doesn't exist (original didn't have one either;
  noted in Phase 3 too).

## Phase 12 — End-to-end testing (done, real automated suite)

`npm test` runs **21 real tests** across 5 files, using Jest + Supertest
against the actual Express app (no real MongoDB reachable in this
sandbox, same limitation as every earlier phase — see what that does and
doesn't prove below).

**Made the app testable first** — a real, necessary fix: `server.js`
called `app.listen()` as a side effect of just being `require()`d, which
would have broken every Supertest test (port conflicts, hanging
listeners). Now only binds a port when run directly
(`require.main === module`), always exports `app` either way.

**A real production robustness bug found here, not just a test
artifact:** with no explicit timeouts, a query against an unreachable
MongoDB hung for **~10 seconds** (Mongoose's default `bufferTimeoutMS`)
before failing — meaning every affected request would hang that long in
production too during a real DB outage, not just in this test
environment. Fixed in `config/db.js`: explicit `serverSelectionTimeoutMS:
5000` and `mongoose.set('bufferTimeoutMS', ...)`, configurable via
`DB_BUFFER_TIMEOUT_MS` so tests can set it even lower. **Effect measured
directly**: the full 21-test suite went from timing out entirely to
running in **11 seconds**.

**What the 21 tests actually cover:**
- `health.test.js` (4): `/`, `/health`, unknown-route 404, Helmet headers present.
- `booking.test.js` (6): empty-body validation (real 400 with per-field
  messages — Mongoose validates before touching the DB), well-formed
  booking passes validation, `/api/bookings/all` auth gate (401 no token,
  401 garbage token, 403 wrong role, passes-gate-then-DB-500 for a real
  admin token — confirms `requireAuth`+`requireAdmin` ordering is correct).
- `auth.test.js` (8): missing-field rejection and the Phase 11 NoSQL
  injection fix (real payload, real 400) for register/login/admin-login;
  `/api/auth/me` with no token.
- `rateLimiting.test.js` (1, isolated in its own file for a fresh limiter
  instance): 11th login attempt in the window → real `429`.
- `aiProxy.test.js` (2): AI service deliberately not running →
  `/api/chat` and `/api/recommend` both return a clean `503`, not a hang
  or crash (Phase 10's error handling, re-verified here as a permanent
  regression test).

**What this does and doesn't prove:** every test above exercises real
Express routing, real middleware ordering, real Mongoose schema
validation, and real JWT verification — none of that is mocked. What
*is* still untested here (same root cause as every earlier phase): actual
successful database reads/writes, since no MongoDB is reachable from this
sandbox. A `201`-on-success booking test or a real login-with-correct-password
test would need to run against a real (rotated) Atlas connection — worth
adding once you have one available.

## Known gaps (intentionally not touched in this pass)

- Full admin dashboard (`admin-dashboard.html`, 1770 lines) is still not
  migrated — Phase 5. The client now has a minimal `/admin/dashboard` page
  that proves the auth chain works (lists bookings in a plain table), not
  a real admin UI.
- No password reset / email verification flow (original didn't have one
  either).
- **Not tested against a real MongoDB instance in this environment** —
  this sandbox has no outbound network access to MongoDB Atlas *or* to
  `fastdl.mongodb.org` (tried `mongodb-memory-server` to spin up a local
  instance for integration testing; the binary download was blocked by
  network egress rules, so that dependency was removed again). What
  *was* verified without a live DB:
  - Every file syntax-checked.
  - Server boots cleanly against an unreachable Mongo URI (doesn't crash).
  - `/`, `/health`, 404 handler all behave correctly.
  - `GET /api/bookings/all`: no token → `401`; garbage token → `401`;
    valid `user`-role token → `403`; valid `admin`-role token → passes
    the auth gate and only then fails at the DB layer with a safe `500`
    (confirms `requireAuth`/`requireAdmin` are wired correctly and
    checked *before* touching the database).
  - `POST /api/auth/*`, `POST /api/admin/login`: correctly reach the DB
    query layer (fail there since there's no DB, not before).

  **Before trusting this in production:** run `node test-connection.js`
  against your real (rotated) Atlas URI, then `npm run seed:admin`, then
  manually test register → login → `/me`, and admin login →
  `GET /api/bookings/all` end-to-end.
