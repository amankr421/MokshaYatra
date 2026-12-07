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
