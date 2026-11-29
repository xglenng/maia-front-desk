# Square payments fallback audit

Date: November 29, 2026

## Branch and boundaries

Branch: `codex/square-payments`, based on `b099e94`.
Isolated checkout: `/private/tmp/maia-square-payments`.

This is an audit and local test preparation, not a payment migration. No production deployment, production database access, environment update, provider registration, real payment, subscription or SMS was performed. No production secrets or `.env` files were copied into this checkout. Runtime application behavior is unchanged. Changes are this report and tests.

## Existing implementation

| Capability | Current code | Status |
| --- | --- | --- |
| Artist/studio OAuth | `app/api/scheduling/square/connect`, shared callback, `packages/scheduling/square/credentials.ts` | Implemented, tenant/user-bound expiring single-use state, encrypted credentials and refresh |
| Catalog-only authorization | `app/api/services/square`, `packages/integrations/square-catalog/` | Independent ITEMS_READ credentials, import and disconnect; does not replace scheduling |
| Scheduling | `packages/scheduling/square/{client,provider,resources}.ts` | Locations, staff, service mapping, availability, customers and booking |
| Deposit payment links | `SquareApiClient.createPaymentLink`, `packages/ai/src/tools.ts` | Square-hosted quick-pay links with integer USD amount and appointment idempotency key; payment access is tied to scheduling connection |
| Deposit payment notifications | `app/api/payments/square/webhook/route.ts` | HMAC signature verification and payment.updated handling; significant reconciliation gaps below |
| Standalone invoices | `packages/invoices/` | Stripe-specific; no Square invoice API adapter |
| Counter card payments and refunds | `packages/checkout/`, existing Stripe refund services | Stripe-specific; no Square card/refund replacement found |
| Maia subscriptions and plans | `packages/billing/`, `/api/billing` | Stripe-specific prices, Checkout and portal; no Square billing adapter |
| Test isolation | `scripts/staging-{config,network-guard}.cjs`, `docs/staging-square.md` | Sandbox host allowlist, synthetic/mocked AI and messaging; existing staging DB endpoint is fixed and not used by this audit |

No Square SDK is installed: the existing integration uses fetch with a Square-Version header and lossless int64 parsing.

## Migration blockers, in priority order

### 1. Financial merchant and tenant binding

The payment webhook verifies HMAC, but selects a payment using only provider and order ID, does not compare `event.merchant_id` against the stored seller, and does not validate amount/currency before marking paid. It does not re-fetch the authoritative payment/order with the expected merchant token. Signature verification alone is not sufficient for seller routing or exact payment reconciliation.

Required: bind payment attempts to organization, artist, Square merchant, location, environment, order and payment IDs; verify completed status, expected amount/currency and refunds, then reconcile transactionally and idempotently. Cover wrong merchant, underpayment, wrong currency, duplicate/out-of-order events, cancellation and rescheduling. Keep studio account connection/financial routing owner-authorized even though catalog/scheduling configuration is shared by staff.

### 2. OAuth permissions do not authorize the implemented payment-link API

`squareReadScopes` contains ORDERS_WRITE but no ORDERS_READ or PAYMENTS_WRITE. Square's CreatePaymentLink reference lists ORDERS_READ, ORDERS_WRITE and PAYMENTS_WRITE. Existing tests intentionally assert that payment scopes are absent. This is appropriate for limited scheduling/catalog connections, but not a ready payment authorization.

Required: a separate, reviewed payments OAuth purpose or explicit upgrade/re-consent, with least privilege for payment/order read, invoicing and refunds as needed. Do not silently broaden catalog-only OAuth or reuse it as payment permission. Keep payment permission independent of which calendar provider an artist uses.

### 3. Sandbox/production identity is not stored on Square connections

The API host is selected from global SQUARE_ENVIRONMENT. Scheduling/catalog connection rows do not store the environment; switching the environment would attempt to reuse stored tokens against another host. Refresh for scheduling also lacks the catalog refresh path's merchant comparison and compare-and-swap protection.

Required: dedicated sandbox app, seller, encrypted credentials and database; future reviewed schema migration to persist provider environment and immutable seller/location binding. Never copy existing production tokens or encryption keys into the sandbox. Add refresh failure/revocation/merchant mismatch handling before enabling payments.

### 4. Standalone invoice flow needs a real provider adapter

Existing studio invoices, issuance, public share token checks, embedded payment, manual-paid actions and reconciliation refer to Stripe IDs and Stripe URLs. Merely replacing the checkout link would break access checks and payment status handling.

Required: provider-aware invoice/payment references and readiness, Square order/customer/invoice create-and-publish adapter, Square-hosted invoice URL sharing via existing Maia SMS/email, cancellation/refund/reconciliation, and provider-aware private PDF/public branding. Preserve historical Stripe links and references. Do not attach or charge a saved card as a substitute for client-initiated invoice payment. Test no-email/no-phone cases against Square's actual invoice rules before committing to the UX.

### 5. Maia subscription billing is a separate project

Square supports recurring subscription plans and an initial discounted phase for a free trial. No Square subscriptions, Cards/Web Payments SDK setup, Square billing webhook/portal equivalent or plan IDs exist here.

Required: three Gavakata-owned subscription plans, explicit customer authorization for recurring payment, customer/card tokenization where needed, application-side MAIA3MONTHS validation mapped to a three-month trial phase, nonstacking/retry rules, cancellation/payment failure handling and admin plan reporting. Studio invoice revenue must remain on each studio seller account; Maia SaaS subscription revenue must use Gavakata's seller account. Confirm Square underwriting/use-case support independently of API capability.

### 6. Provider request and test infrastructure hardening

The general Square client uses fetch without the catalog fetch path's timeout/redirect policy and logs provider detail text. Payment-link URLs are checked for presence but not restricted to expected HTTPS Square hosts. Refund, invoice and subscription events are not implemented. Deposit link creation reuses a Stripe-named ledger field for the hosted URL.

Before implementation: bound requests/retries, sanitize logs, verify Square URL hosts, use explicit provider references, and add mocked failure-path tests followed by actual sandbox end-to-end tests.

## Tests executed

All tests used synthetic data, mocked provider fetches and/or a disposable localhost PostgreSQL container labeled `square-audit-integration`. The test process had an empty inherited environment except PATH and explicit local flags. The preloaded network guard blocked production Square, Stripe, Twilio and unrelated destinations. No real Square API calls were made.

- 50 focused unit tests passed: Square scheduling, OAuth state/token parsing, catalog/import, provider mapping, item import, sandbox payment-link request validation, and unsigned/invalid webhook rejection.
- 1 real PostgreSQL integration test passed: catalog OAuth state ownership and replay, expiry/denial, refresh failure, duplicate import, credentials encryption, foreign-tenant/FK isolation, disconnect, and independent scheduling preservation. Same-studio catalog access is deliberately shared by staff; stale assertions were aligned to that existing policy without changing runtime authorization.
- 6 staging safety tests passed.
- `npm run test:staging-safety` overall failed its existing bootstrap snapshot freshness check; 2 optional bootstrap database tests were skipped. The source schema changed after the checked-in snapshot was generated. Do not initialize shared staging from the stale snapshot; regenerate and review it first.
- TypeScript check passed.
- Next production build, including lint/types, passed, with an existing checkout CSS autoprefixer warning about `end` vs `flex-end`.

## Sandbox readiness and next step

Neither `.env.staging.local` nor `.env.staging-square.local` exists in the main checkout. This audit did not inspect or reuse production credentials. Thus actual seller authorization, hosted invoice payment, refund or recurring charge has not been tested with Square.

Next implementation step: a minimal sandbox-only payments connection plus hardened payment reconciliation, then a single invoice end-to-end. Keep subscriptions as a separately reviewed milestone. Before real sandbox E2E, provide dedicated Square sandbox credentials securely, provision an isolated database with a reviewed fresh snapshot, register a separate HTTPS staging OAuth callback and webhook URL, and retain the existing network/provider guards. The localhost app URL alone cannot complete the current HTTPS-only OAuth callback flow.

## Official references

- Payment link API and required permissions: https://developer.squareup.com/reference/square/checkout-api/create-payment-link
- OAuth permissions: https://developer.squareup.com/docs/oauth-api/square-permissions
- Invoice API: https://developer.squareup.com/reference/square/invoices-api
- Sandbox testing: https://developer.squareup.com/docs/devtools/sandbox/testing
- Recurring plans and free trial phases: https://developer.squareup.com/docs/subscriptions-api/overview

## Branch remediation follow-up

The payment-permission and webhook items now have a sandbox-only implementation on this branch. See `docs/staging-square.md` for operator setup, migration and verification details. The earlier table/findings describe the baseline audited before those changes; they are retained as the migration history. Standalone Square invoices, refunds, counter payments and subscriptions remain separate work. No production behavior/configuration was changed or deployed.
