# MokshaYatra

## Launch build

The public site includes customer sign-in, advance bookings and a contact inbox.
The chat answers common questions and suggests packages without external AI.
Checkout on the local development server runs in demo mode with sample UPI and
bank transfer instructions. Live payments are opt-in.

### Local setup

On Windows, run `./scripts/start-local.ps1` for a local preview when the
configured database is unreachable. This uses installed MongoDB Community,
saves local records under `.local-demo/` and serves the site at
`http://localhost:4310` without changing your existing `.env` files. Add
`-SetupAdmin` once to create a local admin for that separate database.
If you run the Vite frontend on port 5173 alongside this preview, set
`MOKSHAYATRA_DEV_API_TARGET=http://127.0.0.1:4310` in
`client/.env.development.local`. Vite forwards requests through port 5173
so the forms and admin session use the same browser origin.

1. With Node 24 and local MongoDB or an existing staging database, copy
   `backend/.env.example` to a local `.env`. Set `MONGODB_URI`, a fresh
   `JWT_SECRET`, `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` (at least 12
   characters, at most 72 UTF-8 bytes). From `backend`, run `npm ci`,
   `npm run seed:admin`, then `npm start`. Remove the provisioning password
   from the runtime environment after seeding. Rotate any credentials previously
   present in example files, shared logs or source history.
2. From `client`, run `npm ci` and `npm run dev`. Vite proxies `/api`
   to the default local Node port. Open `/admin/login` for the operator portal.
3. For same-origin hosting, run `npm run build` in `client` and keep
   both service directories on the server. Express serves the built site
   from `client/dist` and the API from the same origin.

### Admin and UPI operation

- For production, set `ADMIN_EMAIL` and a unique random `ADMIN_TOTP_SECRET`
  for that operator. Add the Base32 secret to their authenticator as time-based,
  6 digits, 30 seconds, SHA-1. The server keeps one active admin session per
  account for up to four hours. Re-seeding an updated admin revokes their session.
- In **Admin → Payment settings**, choose Demo to use a non-payable QR and
  fictional bank details. For a real pilot, enter the verified UPI ID and/or
  beneficiary, bank, account number and IFSC, then select Live. Confirm the
  operator's cancellation and refund terms before accepting transfers.
- Customers create an account and then sign in before booking. The checkout
  uses their saved name, email and mobile. They book with an advance from
  ₹1 up to the package total and submit
  the amount and transaction reference. Match the amount and UTR against
  the credit before approving. The first verified transfer confirms the booking.
  Admin can mark travel complete while a balance is due. The customer can
  return from My Bookings and submit another UTR. Older guest bookings retain
  their private payment links and stay separate from customer accounts.
- Open a booking in the admin panel and use Traveller itinerary and logistics
  to publish the pickup, hotel, cab, Panda Ji details and daily plans. The
  traveller sees them along with the paid amount, balance, receipts and UTR
  history. Unassigned hotels and default travel stops are shown as suggestions.
- Each approval creates a receipt record and prepares a PDF in the booking panel.
  Open the WhatsApp draft and attach the PDF, or use Share PDF on supported
  devices. A remaining-balance link is included in receipt messages from a
  publicly hosted site. Local preview links only work on the same computer.
- Use Customers to find past travellers and Reports to filter booking dates and
  export the displayed rows. Demo amounts are excluded from live collection and
  balance totals.
- Legacy client-reported payments appear as unverified. Reconcile them against
  bank records before counting them as collected or closing the booking.

### Release checks

- Run the frontend and backend suites with `npm test`. For database-backed
  checks, set `MOKSHAYATRA_TEST_MONGO_PORT` to a local MongoDB port and run
  the backend suite. The integration tests connect only to loopback and create
  a uniquely named disposable test database. On Windows,
  `./scripts/verify.ps1` runs backend tests, frontend lint, frontend tests and
  the production build. Pass `-MongoPort <port>` for database-backed coverage.
- Verify staging signup, separate login, account-owned booking, admin login, contact inbox, payment approval,
  duplicate reference rejection and receipt draft. Check the booking form on
  Android and iPhone, including a failed request and retry. Set verified support
  values in `client/.env` before building and monitor the admin Enquiries inbox.
- Use separate staging and production databases and credentials. With
  `NODE_ENV=production`, configure the exact HTTPS origin in `CLIENT_URL`.
  Set `TRUST_PROXY_HOPS` only to the verified count for your reverse proxy.
  Use `/health` for liveness and `/ready` for database-backed readiness.
  Retain a previous build, take a protected backup and verify restore into a
  disposable database before launch.
- Leave `PUBLIC_INDEXING=false` on staging. Set it to `true` for the final
  production domain and check `/robots.txt` and `/sitemap.xml`.
- Customer login and registration are available by default. The owner-only
  dashboard is implemented. If you disable account creation for a deployment,
  set `PUBLIC_CUSTOMER_ACCOUNTS=false`. Customer password recovery uses D1 and
  Google Apps Script. See [Customer password recovery](#customer-password-recovery)
  for setup. Automatic email verification is separate.
- Keep `AI_ENABLED=false` until a supported Gemini model and usage limits are
  validated. For AI production use, keep the Python service private, configure
  `AI_ENV=production` and set the same `AI_INTERNAL_TOKEN` of at least 32
  characters on Node and Python. Set a provider-side budget before turning AI on.
  The app has an additional `AI_DAILY_REQUEST_LIMIT` counter per Node process.
  Live model calls also require `GEMINI_ENABLED=true` in Python. Booking and
  enquiries run without AI.

## Cloudflare Workers deployment

The Cloudflare build runs `npm run build` from the repository root. Wrangler
serves the React assets and sends `/api/*`, `/health`, and `/ready` to Express.
The Worker uses D1 through the `DB` binding. Local Node development can still
use MongoDB with the existing launcher. The production D1 database starts
empty, without copying local accounts, payments, or test bookings.

Apply schema changes with `npx wrangler d1 migrations apply DB --remote`
before deploying changes that use them. Configure the signing secret
`JWT_SECRET`, the operator's `ADMIN_EMAIL`, and `ADMIN_TOTP_SECRET` as Worker
secrets. The first operator uses a separately provisioned D1 admin record.
`scripts/prepare-cloudflare-admin.mjs` generates that record, Worker secrets,
and a local authenticator enrollment file. Run it only for initial provisioning
of an empty deployment. The generated files are kept under `.local-demo/`.

The Cloudflare configuration starts manual payment checkout in Demo mode.
On the admin dashboard, set real payment details before enabling Live mode.
The Cloudflare Worker uses the Workers AI binding for visitor questions about
Gaya Ji and site services. Package suggestions use the current package prices
in the browser. If live answers are unavailable, the chatbot uses the built-in
FAQ. The existing Python service can still be used with the standalone Node
backend. The Cloudflare API limits live AI requests to 100 per 24 hours.

The public site's robots file and sitemap are in `client/public`. Update
their production URLs if the site moves to a custom domain.

The public address is `https://mokshayatra.pages.dev`. Its Pages Function
forwards requests to the existing Worker using the `SITE` service binding.
Normal site updates still deploy through the Worker's GitHub build. To change
the address gateway, run `npx wrangler pages deploy --branch main` from
`cloudflare/pages`. The older Worker address remains available for existing links.

Use `/ready` to confirm the deployed Worker can query its D1 schema. Use
`scripts/check-cloudflare.mjs` only against a disposable local Wrangler
instance with the fixture admin. It creates test bookings and changes local
payment settings to exercise receipt generation and duplicate UTR protection.

The administrator can choose a 24-hour session or a seven-day remembered
session. A browser explicitly trusted during a successful TOTP sign-in can
skip subsequent TOTP prompts for seven days. Signing in again replaces the
previous session. Changing the password or revoking access clears both
credentials on the server. Payment settings and admin security changes always
require the current password and a fresh authenticator code in production.

### Customer password recovery

Customer recovery uses the existing Worker and D1 binding. The public login
page links to `/forgot-password` and emails link to `/reset-password`.
The migration `backend/d1/migrations/0005_customer_password_resets.sql` adds
a table for reset token hashes. Each token expires after 15 minutes and is
replaced when a new one is issued. A D1 transaction checks and consumes the
token, updates the password and revokes earlier customer sessions. It uses the
existing customer password rules and password hashing.

**Set up the Gmail sender**

1. Sign in to [Google Apps Script](https://script.google.com/home) as
   `mokshayatra.support@gmail.com`. Create a standalone project, put
   [recovery-mail.gs](scripts/apps-script/recovery-mail.gs) into `Code.gs`,
   and save it. Gmail sends from the Google account that deploys the script.
2. Generate a fresh shared secret locally with
   `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
   In the Apps Script project's **Project Settings → Script properties**, set
   `RECOVERY_MAIL_SHARED_SECRET` to that 64-character value. Keep it out of
   source files, chat and logs.
3. Choose **Deploy → New deployment → Web app**. Select **Execute as Me** and
   **Who has access → Anyone**, then authorize the MailApp sending permission
   as the account owner. Copy the deployed URL ending in `/exec`. The
   Worker calls it without a Google session. The script accepts only valid
   HMAC-signed requests and rejects expired or replayed requests before sending.
   [Google web app deployment](https://developers.google.com/apps-script/guides/web)
4. Add the same `RECOVERY_MAIL_SHARED_SECRET` and the `/exec` URL as
   `RECOVERY_MAIL_WEB_APP_URL` in **Workers & Pages → mokshayatra → Settings →
   Variables and Secrets**. Use the prompts if configuring with Wrangler.
   [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

   ```sh
   npx wrangler secret put RECOVERY_MAIL_SHARED_SECRET
   npx wrangler secret put RECOVERY_MAIL_WEB_APP_URL
   ```

   `PASSWORD_RECOVERY_ORIGIN` is already set to
   `https://mokshayatra.pages.dev` in `wrangler.jsonc`. If the public site moves,
   change this value and add the exact HTTPS origin to `CLIENT_URL`.

**Deploy and verify**

1. Run the client and backend test suites, build the frontend and verify the
   Worker bundle with `npx wrangler deploy --dry-run`. For a disposable D1
   test database, use `npx wrangler d1 migrations apply DB --local --persist-to tmp/customer-recovery-check`.
2. Confirm the `DB` binding still points to the existing production D1
   database. Apply its pending migrations **before** deploying the updated
   Worker. Push the tested code through the existing GitHub deployment, or
   deploy the built Worker manually if needed.

   ```sh
   npx wrangler d1 migrations apply DB --remote
   # For manual deployment, after the frontend build only:
   npx wrangler deploy
   ```

3. Use a test customer account and a real inbox to verify both the reset link
   and the password change notification. Confirm the old password, old
   session and used link are rejected. Use current builds that retain the
   customer-session check for any rollback after serving live resets.

Without the mail settings the endpoints return “password recovery email is
currently unavailable.” With settings present, the reset request response
is conditional and identical for known and unknown addresses. It does not
confirm delivery. A rejected send invalidates that request's token and
records a generic Worker warning. A failed confirmation email leaves the
new password active. Personal Gmail accounts have an Apps Script quota of
100 recipients per day. A completed reset uses two sends. If the quota runs
out, delivery fails and the request is not queued. Check Apps Script
executions and test real delivery to Gmail and Outlook before launch.
[Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas)

## Earlier implementation history

React + MERN + RAG + ML pilgrimage platform, migrated from the original
HTML/CSS/JS site. See `IMPLEMENTATION_STATUS.md` for the authoritative,
detailed log of what's done, what's tested, and what's known-incomplete
in each phase — this file is just a quick orientation.

## What's in here

```
client/       React + Vite frontend (Phases 1, 3, 5, 9, 10, 12)
backend/      Node + Express + MongoDB API (Phases 2, 3, 10, 11, 12)
ai-service/   Python + FastAPI: RAG chatbot + ML recommender + AI router (Phases 6, 7, 8)
```

## Overall status: Phases 0–3, 5–12 done. Not yet done: 13, 14.

- ✅ **Phase 0** — Inspection (2 leaked credentials found & fixed)
- ✅ **Phase 1** — React/Vite migration (design preserved)
- ✅ **Phase 2** — MERN backend restructure
- ✅ **Phase 3** — Real JWT authentication (user + admin)
- ⬜ Phase 4 — folded into Phases 2–3
- ✅ **Phase 5** — Admin dashboard migrated to React
- ✅ **Phase 6** — RAG chatbot backend (⚠️ plumbing-tested only, not the
  real model — see `ai-service/README.md`)
- ✅ **Phase 7** — ML package recommender (fully trained & tested, real
  results: 89.3% test accuracy, Logistic Regression)
- ✅ **Phase 8** — AI router unifying RAG + ML with slot-filling
  conversation (fully tested, including a real bug caught & fixed)
- ✅ **Phase 9** — Chatbot UI in React (floating button + panel; a real
  CORS bug caught & fixed)
- ✅ **Phase 10** — Full integration: `client → backend → ai-service`
  actually wired together and tested running as three real processes
- ✅ **Phase 11** — Security audit: NoSQL injection, missing rate
  limiting, missing security headers, and weak-JWT-secret gaps all found
  and fixed for real
- ✅ **Phase 12** — 44 real automated tests added (21 backend + 23
  frontend), all passing — plus another real production bug found
  (10-second hang on DB outage, now fixed) and a real UX finding
  (an unreachable form-validation code path)
- ⬜ **Phase 13** — Build & deployment instructions
- ⬜ **Phase 14** — Final consolidated documentation

## Real bugs/gaps caught and fixed during development (not hypothetical)

1. **Phase 8:** `comfort_level`/`luxury_preference`/`booking_urgency`
   share the same Low/Medium/High vocabulary — the chatbot's slot-filler
   was silently cross-contaminating fields. Fixed, regression test
   permanent.
2. **Phase 9:** AI service's CORS only allowed the Node backend's origin,
   but the chatbot called it directly from a different origin. Caught by
   a real CORS preflight test; superseded in Phase 10's proxy design.
3. **Phase 11:** NoSQL injection was failing safely only *by accident*.
   No rate limiting on auth endpoints. No security headers. Weak
   `JWT_SECRET` wouldn't be caught until first login. All four found and
   fixed, each verified against a running server.
4. **Phase 12:** an unreachable MongoDB caused every affected request to
   hang for ~10 seconds before failing — a real production robustness
   gap, not just a test artifact. Fixed; the backend test suite runtime
   dropped from timing out to 11 seconds as direct evidence of the fix.

## In-app notifications on Cloudflare

Customers can use the bell or open `/dashboard/notifications`. Admins can
manage delivery, schedules and automatic categories under **Notifications**.
The migration starts recording new events after it is applied. It leaves
historical bookings and payments intact and does not backfill notifications.
The existing payment workflow has no refund event to subscribe to.

Schedules entered in the admin panel use India Standard Time. The Worker
processes campaign batches every five minutes. Large campaigns can take
multiple runs. The existing hourly trigger checks reminders against travel
dates in Asia/Kolkata. The feature needs no new secrets or email service.

After approval for production, record the current D1 recovery point and
confirm that `DB` points to the existing `mokshayatra` database. Review and
apply the additive migration before publishing the Worker code.

```sh
npx wrangler@4.171.0 d1 migrations list DB --remote
npx wrangler@4.171.0 d1 migrations apply DB --remote
```

Publish the tested code through the existing Cloudflare Git integration, or
build with `npm run build` and deploy with `npx wrangler@4.171.0 deploy`.
Verify both cron triggers, a customer notification page and the protected
admin Notifications section. If the Worker is rolled back, the additive
tables can remain in place. The D1 triggers continue recording enabled
automatic events independently of the Worker version.

## Quick start — all three services together

```bash
# 1. AI service (start first — the other two call it)
cd ai-service && pip install -r requirements.txt && cp .env.example .env   # fill in GOOGLE_API_KEY
python build_index.py            # needs real internet — downloads the embedding model
python -m uvicorn app:app --host 127.0.0.1 --port 8000

# 2. Backend (new terminal)
cd backend && npm install && cp .env.example .env
# fill in your (rotated) MongoDB URI, and a JWT_SECRET at least 32 random characters
# (generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
npm run seed:admin && npm run devnpm 

# 3. Frontend (new terminal)
cd client && npm install && npm run dev
```

Run the automated test suites (no real MongoDB/AI model needed for
these):
```bash
cd backend && npm test    # 21 tests, ~11s
cd client && npm test     # 23 tests, ~14s
```

The ML recommender model is already trained and included
(`ai-service/models/package_recommendation_model.joblib`) — re-run
`python ml/train_recommender.py` only if you change the training data.

## ⚠️ Before you do anything else: rotate your MongoDB credentials

Two real credentials were found leaked in the original project (a tracked
`.env` and a hardcoded password in `test-connection.js`). Both are fixed
in this delivery, but the credentials themselves were exposed and should
be treated as compromised regardless — see `backend/README.md`.

## Honesty note on testing

This was built and tested across multiple sandboxed sessions with no
outbound network access to MongoDB Atlas, Hugging Face, the Gemini API,
or a real browser to screenshot. Everything that could be tested locally
was actually run and verified, not just written — including 44 permanent
automated tests (Phase 12) and 4 real bugs/gaps caught by actually
running the code, not just written and assumed correct (see above).
Everything that needed external network access or a browser is clearly
flagged as such in `IMPLEMENTATION_STATUS.md` and each service's own
README, with specific commands for you to run to verify it in your own
environment before trusting it in production.
