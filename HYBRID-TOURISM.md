# Hybrid tourism booking release

## Behavior

- The three existing packages remain in the tourism catalog. Prices and inclusions use the existing catalog records. The comparison reads published packages and their service configuration from the Worker.
- A standard request records an itemized integer-paise snapshot. Staff approve availability, then explicitly open payment. Standard trips require the full balance before confirmation. Checkout follows the existing Demo, Live or Disabled setting, and the existing UTR review generates the receipt.
- Custom enquiries retain the existing enquiry and quotation records. Drafts suggest only applicable configured prices. Staff must check availability, confirm the full itinerary and fill in charges the draft could not infer. Accepting a quote preserves the existing admin conversion and live payment checks.
- The dashboard uses existing booking and receipt routes. Pending, unpaid standard requests can be cancelled by their account owner before payment opens. Later cancellations go through the published support policy.
- Published packages with no approved price or enabled standard-booking setup remain quote-only. Enter vetted terms and rates in **Tourism management → Pricing and Services**. Optional extras stay unavailable until enabled with a positive rate. Group limits, minimum notice and capacity are per package.

## Storage and notification changes

Migration `0007_hybrid_tourism_booking.sql` adds two booking JSON indexes, two D1 triggers and four configurable notification kinds. It performs no backfill and updates no existing records. New standard bookings store snapshot, workflow stage and activity fields in the existing booking record. Pricing configuration uses separate records in existing site-content storage that are excluded from site-content responses. Quote revisions are stored with their enquiry. Existing booking, payment, security and cron code paths are reused.

Standard requests use an account-scoped idempotency key. A changed price or terms returns a conflict so the customer can review the new estimate. Existing notification uniqueness prevents repeated transitions from duplicating notices. The new triggers supply approvals, rejections, payment requests and accepted quotation alerts. Existing triggers supply booking received, quotation issued, transfers, receipts, confirmation, reminders, cancellation, completion and feedback.

## Verification and release

For a manual Demo quotation checkout on the isolated local D1 database, start the Worker on loopback with `wrangler dev --local --ip 127.0.0.1 --port 4496 --persist-to tmp/hybrid-manual-review --define MOKSHAYATRA_D1:true MOKSHAYATRA_LOCAL_TOUR_DEMO:true` and the existing local fixture variables. Keep Payment settings in Demo. Send a custom request as a test customer, issue an itemized quote with services confirmed as the local admin, accept it as the customer, then convert it as the admin. The customer can submit a fictional transfer reference using the Demo checkout. Verify it as the local admin and download the Demo receipt from the booking. Production builds omit the local define and keep the Live payment requirement for quote conversion.

Use disposable D1 for `scripts/check-hybrid-tourism.mjs`. The script rejects non-loopback URLs and uses synthetic customers, credentials and transfer references. It switches only the local fixture between Demo and simulated Live to exercise the legacy conversion guard. Use a fresh fixture admin with the established local test password and TOTP secret. The optional browser fixture file contains test session material. Keep it under the ignored `tmp` directory.

After production approval:

1. Verify the binding targets the existing MokshaYatra D1 database. Record its current Time Travel bookmark with `npx wrangler@4.171.0 d1 time-travel info DB --json`.
2. Review pending migrations with `npx wrangler@4.171.0 d1 migrations list DB --remote`. Apply the additive migration with `npx wrangler@4.171.0 d1 migrations apply DB --remote` before the code release.
3. Push the reviewed release to the existing Worker Git build. The Pages gateway continues to serve the Worker. Confirm `/ready` and the live package comparison before enabling standard booking.
4. In the admin panel, verify the existing package prices and inclusions, then configure terms, availability, capacity and any approved add-on rates. Keep the existing payment mode. Verify with an isolated customer and demo checkout, or verify private flows in a non-production environment if production is Live.
5. If application rollback is needed, turn off new standard requests and check for outstanding standard bookings before rolling back the Worker. Keep the additive migration and recorded data. An older Worker lacks the standard-stage payment safeguards.

No payment-provider setup, new secrets or cron schedule changes are required.

## Interactive planner launch

Migration `0008_tourism_launch_configuration.sql` adds a revised-price notification kind and trigger, and stages owner-approved configuration for the three existing tourism packages. It preserves bookings, quotations, destinations, customer and payment records. The staged price and service records initially leave standard requests off. Deploy the Worker that understands the new rules, then run `wrangler d1 execute DB --remote --file scripts/activate-tourism-launch.sql`. Activation targets only the three pending launch records. A later admin save supersedes that package's staging marker.

Before applying the migration, save a D1 Time Travel bookmark and export the three matching rows from `tourism_packages` and any `tourism-pricing:` rows from `site_content`. Keep that backup private. If you need to stop new requests, disable standard booking for the three packages in Tourism Management. To roll back prices, restore only the backed-up tourism fields after checking for subsequent edits. Keep the newer Worker while any revised offers remain pending, as the older Worker does not provide the acceptance controls. D1 Time Travel restores the whole database and can overwrite intervening customer activity. Reserve it for incident recovery after reviewing the effects of a full restore.

For the launch smoke test, apply the migrations and the activation SQL to a fresh isolated local database, start the fixture Worker on port 4497 with the local Demo define documented above and run `node scripts/check-tourism-launch.mjs` with the seeded local administrator. The script uses synthetic accounts and transfer references. Production continues to use its existing payment mode. Custom quotation conversion requires Live configuration on production, while the isolated Worker can use its explicit Demo override.

## Direct checkout

Migration `0009_tourism_direct_checkout.sql` creates date-wise capacity and reservation tables, transfer-reference deduplication and a full-payment notification. It adds no availability and changes no existing booking. Direct checkout uses the existing payment mode and published rates. The initial custom base routes use the approved package prices and published stops until an administrator saves explicit overrides. In **Tourism Management → Availability Calendar**, select a date or **Apply to a date range** for up to 31 inclusive days. Enter verified booking limits and supplier capacity for each resource and save. Blank fields leave saved values in place. A missing capacity is unavailable and a zero closes availability to new bookings. A range update that would reduce a resource below existing reservations fails as a whole.

In **Pricing and Services → Direct checkout**, the default advance is 25% with a balance deadline one day before travel. Set package overrides and custom route prices if needed. Each direct booking snapshots its rates, payment choice and deadline. Availability stays on hold for 30 minutes for an unpaid booking and remains reserved while a submitted transfer is pending or a payment has been verified. Staff should reconcile a transfer submitted after expiry through support. Demo receipts remain in the existing ledger.

To exercise checkout locally, apply the migrations and launch seed to a disposable D1 database under `tmp/tourism-direct`, start the fixture Worker on port 4498 and run `node scripts/check-tourism-checkout.mjs`. The test advances expiry on synthetic records through the local SQLite fixture. Before any deployment, record a D1 bookmark and a scoped backup, then verify the production payment mode against the owner's approval. For rollback, pause new direct requests and reconcile any reserved or pending payments before rolling back the Worker. Keep the schema and histories.
