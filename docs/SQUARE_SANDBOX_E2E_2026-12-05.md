# Square sandbox end-to-end verification — December 5, 2026

## Result

The existing Square **appointment deposit** integration passed a real Square
sandbox exercise against the isolated Render service. This was Square's hosted
Checkout API Sandbox Testing Panel, using its **Test Payment** simulation; no
real card or money was used. It was not a standalone Square invoice test.

- Service: https://maia-render-staging.onrender.com
- Deployed commit: `a7381d3` on `codex/square-payments` (automatic deploys off).
- Separate database: `maia_square_staging`, containing synthetic test records.
- Test tenant: `Maia Square Sandbox Test`.
- Amount: USD 1.00.
- Appointment: `b3845460-c531-4231-b49c-67ef2501e8d3`.
- Square payment: `wXEqmrI5vIphcLd3TMX8bF433EUZY`.

## Configuration and observations

Only the application's **Sandbox** OAuth redirect and existing **Sandbox**
`payment.updated` subscription were changed from the old Railway destination to:

- `https://maia-render-staging.onrender.com/api/integrations/square/callback`
- `https://maia-render-staging.onrender.com/api/payments/square/webhook`

The existing webhook signature key was retained, not rotated. Square's sample
event returned 200 after staging woke up. Its first attempt timed out during
free-instance cold start. This is a staging availability limitation, not evidence
of a successful payment; the separate actual payment below confirmed settlement.

A synthetic studio owner signed in to Maia staging. The existing payment-upgrade
OAuth route completed with the dedicated Square sandbox seller, and the seller's
sandbox location was selected through Maia's settings UI. OAuth payment scope
verification completed in the application's callback.

`scripts/square-sandbox-e2e.ts` called the existing `createDepositRequest` business
logic with a synthetic appointment. Square returned a `sandbox.square.link` URL.
Calling the business logic again reused the link and retained one payment ledger.
The sandbox checkout panel then completed its Test Payment action and triggered
Square's real sandbox webhook delivery to staging.

The shared staging database subsequently contained:

| Field | Verified value |
| --- | --- |
| Payment status | PAID |
| Amount / currency | 100 / usd |
| Confirmation method | SQUARE_WEBHOOK |
| Provider payment ID | Matches the sandbox payment above |
| Appointment status | CONFIRMED |
| Deposit status | PAID |
| Payment ledger count for appointment | 1 |

## Security and retry checks

Additional synthetic events were sent only to the staging endpoint, using its
existing sandbox signature key for the signed cases:

| Case | HTTP result | Stored result afterward |
| --- | --- | --- |
| Unsigned event | 400 | Unchanged |
| Wrong merchant for this order | 409 | Unchanged |
| First and second duplicate completed event | 200 each | One PAID ledger |
| Late event claiming FAILED for the actual completed payment | 200 | PAID / CONFIRMED preserved |

The last case verifies that the authoritative Square payment controls settlement,
rather than trusting the notification's claimed status. These replay events were
locally constructed security tests; the original successful payment event was
actually delivered by Square.

Read/write database inspection used only this staging database with certificate
verification enabled. A temporary single-IP external allowlist was restored in a
finally block after each operation. No production database, secrets, deployment,
Square production settings, live SMS, real payment, or customer record changed.

## Repeating the fixture

The opt-in TypeScript fixture runner refuses other database names/hosts, requires
sandbox flags and a sandbox application ID, and checks the synthetic tenant name.
It uses the private `/private/tmp/maia-square-sandbox-session.json` IDs from the
staging signup exercise. That file contains private test credentials and must not
be committed or printed. The fixture/result files are also private temporary files.

Run only with an explicitly isolated staging environment and the existing network
and server-module guards:

```
node --require ./scripts/square-staging-guard.cjs \
  --require ./scripts/staging-server-module-guard.cjs \
  --import tsx scripts/square-sandbox-e2e.ts prepare
# Complete Test Payment in the returned Square sandbox checkout panel.
node --require ./scripts/square-staging-guard.cjs \
  --require ./scripts/staging-server-module-guard.cjs \
  --import tsx scripts/square-sandbox-e2e.ts verify
```

Required opt-in: `MAIA_SQUARE_E2E_LIVE_SANDBOX=1`. Configure only sandbox credentials,
the dedicated database, `MAIA_SQUARE_STAGING_GUARD=1`, and `PGSSLMODE=verify-full` for
external Render database access. The runner is not part of app startup or deploy.
The prepared fixture is retained rather than creating another payment on rerun.

## Scope still outstanding before an artist processor choice can ship

The existing Square payment connection shares the scheduling connection. Artist
processor selection needs an independent, tenant-scoped payment configuration so
choosing Square does not silently switch calendars. Standalone studio invoices,
refunds, counter payments, historical-provider routing and their UI remain outside
this deposit implementation. Maia SaaS subscription billing remains separate.

Do not expose or deploy a production Stripe/Square selector based only on this
successful deposit test. No production rollout is authorized.
