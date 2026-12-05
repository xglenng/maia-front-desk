# Stripe/Square artist payment production release

User explicitly authorized production rollout on December 5, 2026. Separate approval covered creating the production Square webhook and saving its signing key in Render.

Production is the existing Render service `srv-dbd4k6qvcj2c73es2n30` (despite the older Railway reference in AGENTS.md), using the `main` branch. Canonical configured app origin is `https://maia-production-preview.onrender.com`. Square's registered production OAuth callback matches that origin. When connecting from another app alias, Maia returns the owner to canonical payment settings before starting OAuth, preserving the authenticated callback flow.

Square production is enabled only with `MAIA_SQUARE_PAYMENTS_ENABLED=true`, production Square application credentials, and matching HTTPS OAuth/webhook endpoints. Sandbox credentials and invoice links cannot be used in production. Payment-only authorization remains separate from calendar connections. Studios must connect their own Square seller and choose an active location. Stripe remains the default for artists without an explicit choice. Maia subscription billing remains unchanged.

The selector is available in payment settings and embedded onboarding. Onboarding deposit readiness uses the selected artist payment account independently of calendar configuration. Existing invoices/deposits retain their original processor, seller, location, and environment. Square full refunds remain owner-only and idempotent. No real customer payment is initiated by rollout verification.

Production's journal stopped at 0038, while operator tooling had already applied 0039/0040. The release-specific migration validates those schema definitions before recording their hashes, then applies 0041/0042 atomically with lock/statement timeouts. Existing payment/invoice counts are checked before commit. Unknown migration history or schema drift stops and rolls back the transaction. The generic baseline test also exposes a pre-existing duplicate owner_welcome_emails migration, so no blanket migration runner is used.

Validation: production-mode mocked provider/PostgreSQL integration, sandbox regression, owner/tenant isolation, OAuth canonical origin, environment/URL restrictions, pending/failed/completed refunds, original-account routing, and a disposable-database test of the exact production migration. TypeScript and Next build pass. Broad suite: 525 pass, 3 pre-existing failures (browser API source guard and two compliance source assertions), 37 opt-in integrations skipped. No lint script exists.

Rollback: disable `MAIA_ARTIST_PAYMENT_PROCESSORS_ENABLED` and `MAIA_SQUARE_PAYMENTS_ENABLED` if necessary, then restore the previous application commit. Keep additive tables, binding columns, and original credentials to preserve payment history; do not drop financial records. Existing Stripe billing and credentials are not changed.

## Deployment outcome

Runtime commit `9dd841ef20b1efba54f1daa5ccb50237a44aa730` deployed successfully to production (Render deployment `dep-dca8l02vcj2c73dq8je0`). The production migration completed through 0042 with financial record counts preserved. Square production subscription `wbhk_8f2ecc8c3ace47548e1f9bf2c323f7a5` is enabled for 11 invoice/payment/refund events; its private signing key is stored in Render.

Post-deploy verification: unauthenticated artist payment settings and invoice API requests returned 401; an invalid Square signature returned 400; a correctly signed synthetic unknown-order event returned 200 without changing a payment. Square Developer Console independently delivered its own `payment.updated` example to the production URL and displayed Response 200 OK. No real payment, refund, or customer message was initiated by verification. Visual owner settings requires the owner's normal login; no studio session was impersonated. The canonical production payment settings page is `/settings/payments`.

Connection follow-up: Render terminates HTTPS before forwarding to Next. The Square connection's canonical-host check now compares the public Host header rather than Next's internal request scheme, preventing an authorization redirect loop. An integration regression exercises an internal HTTP URL with the public HTTPS Host and confirms the registered callback remains HTTPS. Alias hosts still redirect to canonical authenticated settings. Production-mode tests (32), sandbox regressions (37), typecheck, and build pass.
