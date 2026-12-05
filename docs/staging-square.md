# Square sandbox staging

Default staging remains fully isolated. The opt-in mode allows only HTTPS to
connect.squareupsandbox.com:443 in addition to the verified staging database and
loopback. Provider fetch redirects fail closed. AI and messaging remain mocked.

Private `.env.staging-square.local` accepts only SQUARE_APPLICATION_ID (sandbox-
prefix), SQUARE_APPLICATION_SECRET and a dedicated 32-byte base64
COMPLIANCE_ENCRYPTION_KEY. The file is ignored by Git. Never reuse production
encryption keys or copy customer conversations into staging.

Run `npm run staging:square:check`, then `npm run staging:square:dev`.
Open http://127.0.0.1:3100 and sign in to a staging account. In the Square developer
application, register a dedicated HTTPS staging OAuth callback before authorizing.
The current Square code flow requires HTTPS even in sandbox. The local HTTP
address is suitable for inspecting the staging app but is not a ready OAuth
callback. Configure a dedicated HTTPS staging origin and matching redirect before
continuing; do not use the production callback or relax network guards. Source:
https://developer.squareup.com/docs/oauth-api/create-urls-for-square-authorization

In Settings -> Scheduling, authorize the sandbox account and map the staging
artist, location and services. Test only synthetic clients such as Will Glenn.
This mode enables sandbox booking/deposit API operations but does not enable
live GPT-6 evaluation inside the app or actual SMS delivery. Full model + provider
testing needs a separately reviewed isolated harness or staging runtime.

Validation: staging safety 5 passed, 1 skipped; TypeScript passed. OAuth connection
and booking have not yet been executed. No production configuration was changed.

## Payment-permission and webhook work on codex/square-payments

Production is unchanged. New financial authorization and reconciliation are intentionally sandbox-only. Catalog-only OAuth still requests ITEMS_READ; ordinary scheduling does not gain financial permissions.

### Information needed from the operator

In https://developer.squareup.com/apps, choose the intended application and select **Sandbox**. Create/select a Sandbox test seller and record its location ID. Use the Sandbox OAuth application ID (sandbox- prefix) and Sandbox application secret. Do not use a real seller's access token or production credentials, and do not paste secrets into chat.

Choose a dedicated HTTPS sandbox origin, either an isolated staging app or a temporary tunnel to the isolated local runtime. Never register production Maia URLs for these tests. Register:

- OAuth callback: `https://YOUR-SANDBOX-HOST/api/integrations/square/callback`
- Sandbox webhook: `https://YOUR-SANDBOX-HOST/api/payments/square/webhook`, subscribed to `payment.updated`

Keep the webhook signature key from that Sandbox subscription. The signature calculation uses the exact notification URL, so hostname/path changes require updating the configuration. Both URLs must use the same HTTPS origin for this launcher.

Save secrets only in the ignored `.env.staging-square.local` file of the sandbox checkout, with restrictive local file permissions. Allowed entries:

```
SQUARE_APPLICATION_ID=sandbox-REPLACE_WITH_SANDBOX_ID
SQUARE_APPLICATION_SECRET=REPLACE_LOCALLY
COMPLIANCE_ENCRYPTION_KEY=REPLACE_WITH_NEW_DEDICATED_32_BYTE_BASE64_KEY
SQUARE_REDIRECT_URI=https://YOUR-SANDBOX-HOST/api/integrations/square/callback
SQUARE_WEBHOOK_NOTIFICATION_URL=https://YOUR-SANDBOX-HOST/api/payments/square/webhook
SQUARE_WEBHOOK_SIGNATURE_KEY=REPLACE_LOCALLY
```

The launcher sets SQUARE_ENVIRONMENT=sandbox and MAIA_SQUARE_PAYMENTS_SANDBOX_ENABLED=true itself, and keeps Stripe, Twilio and other provider credentials out of the child environment. The developer can generate the dedicated encryption key and initialize the disposable test database; neither requires reusing production values. `staging:square:dev` still requires the separately verified staging database configuration: do not point it at production or substitute an arbitrary endpoint for the existing database allowlist. A dedicated hosted/tunneled staging runtime has not yet been provisioned.

### Branch behavior and migration

Migration `0041_square_payment_binding.sql` adds immutable-at-creation merchant/location/environment references to payment rows and an explicit payment-authorization flag to scheduling connections. Existing records are left unbound and unapproved, never guessed/backfilled. A unique merchant/environment/order index prevents duplicate bound payment ledgers. The migration and regenerated full staging bootstrap were tested only in disposable local PostgreSQL.

After the sandbox schema is initialized and the studio/location mapped, an authenticated **studio owner** can explicitly upgrade using `/api/scheduling/square/connect?organizationId=STUDIO_UUID&artistId=ARTIST_UUID&payments=1`. This adds ORDERS_READ, ORDERS_WRITE, PAYMENTS_READ and PAYMENTS_WRITE to the scheduling scopes. Financial OAuth state uses a separate hash purpose, and the callback verifies owner, sandbox mode, merchant and granted scopes before recording approval. A normal scheduling reauthorization removes financial approval. There is no automatic permission escalation for existing connections.

Deposit links require that approval and bind the exact seller/location/environment. Legacy unbound pending links fail closed for support review. New hosted URLs use checkout_url, leaving provider_payment_intent_id available for the actual Square payment ID.

The webhook verifies HMAC, serializes each ledger's reconciliation, verifies its bound merchant and current connection, re-fetches payment/token status with the expected seller credentials and checks payment ID, order, location, amount, currency and refund state. Missing/mismatched bindings are not settled. Provider failures return retryable errors; duplicate/late events cannot overwrite paid/refunded status. Canceled appointments remain canceled even when a verified payment arrives, with the payment visible for review. Invoice/refund/subscription migration remains outside this change.

Rollback: do not drop binding columns while newer code is using them. On an isolated test environment, revert code first; optional schema rollback drops the new check/index and added columns, losing sandbox binding metadata. No production migration or rollout is authorized by this branch.

### Verified so far

Provider requests were mocked; actual Square authorization, hosted checkout and webhook delivery have not been exercised against Square yet. Local tests cover owner consent/state replay, authoritative payment checks, merchant/location/amount/currency mismatch, provider errors, concurrency/duplicates, canceled appointments, paid/refunded status protection, migration defaults/constraints and clean schema bootstrap. Production Square, Stripe, Twilio and unrelated outbound hosts are blocked by the test network guard.

References: https://developer.squareup.com/reference/square/checkout-api/create-payment-link ; https://developer.squareup.com/reference/square/payments-api/get-payment ; https://developer.squareup.com/docs/webhooks/step3validate ; https://developer.squareup.com/docs/devtools/sandbox/overview

Final branch verification: 62 focused tests passed, 1 optional Unix-socket bootstrap test skipped, no failures; TypeScript and the Next production build (including lint/type validation) passed. The runnable Docker bootstrap test covered the same refreshed schema on disposable PostgreSQL. No actual Square sandbox requests or financial operations were performed.

## Render Square sandbox (November 29, 2026)

The isolated service is https://maia-render-staging.onrender.com on
`codex/square-payments`, with automatic deploys disabled. Its dedicated free
Postgres database is `maia-square-staging-db` / `maia_square_staging`; it contains
schema only, no production copy. No cron is attached. AI and Twilio are mocked,
Stripe billing is disabled, and unrelated messaging secrets were removed.
Startup preloads `scripts/square-staging-guard.cjs`, which rejects production
credentials/database configuration and restricts outbound connections to the
pinned database, loopback, and Square sandbox. This is defense in depth, not OS
network isolation (Render's network isolation feature was unavailable on this plan).
Free resources have Render's availability/expiration limits; no paid upgrade was made.

Local disposable sandbox: `node scripts/square-local.cjs`. It uses only private
`.env.staging-square.local` and `.env.square-local.json`, never the production
configuration. Both are ignored; keep permissions 0600. Stop with Ctrl-C; remove
the disposable `maia-square-local` Docker container when finished. Tunnel command:
`/private/tmp/maia-square-tools/cloudflared tunnel --url http://127.0.0.1:3100 --no-autoupdate --protocol http2`.
A new quick tunnel changes its URL; update both callback URLs and the Square console.

In https://developer.squareup.com/apps select the application, choose **Sandbox**,
then **Locations** for the Sandbox Location ID. Credentials are on the Sandbox
Credentials/OAuth pages. Edit the private file with `open -e .env.staging-square.local`.
`SQUARE_LOCATION_ID` is an optional reference; payment locations are selected from
the authorized sandbox seller, not trusted from a global environment variable.
Never paste access tokens or application secrets into chat.

Register the exact `/api/integrations/square/callback` URL in sandbox OAuth.
Register `/api/payments/square/webhook` for sandbox `payment.updated` notifications.
The signature key must belong to that exact subscription/URL; save it as
`SQUARE_WEBHOOK_SIGNATURE_KEY`. Hosted staging and the temporary tunnel are separate
subscriptions and may have different signature keys. OAuth/payment/webhook testing
remains incomplete until the console setup and an actual sandbox seller flow pass.
Production must not be redeployed or migrated as part of these instructions.

## Actual provider verification — December 5, 2026

The sandbox OAuth callback, hosted checkout simulation and automatic deposit
settlement have now passed against Square and the isolated Render service. See
[SQUARE_SANDBOX_E2E_2026-12-05.md](./SQUARE_SANDBOX_E2E_2026-12-05.md) for the exact
scope, results and remaining standalone invoice / independent payment-connection
work. Earlier sections saying no actual sandbox requests had run describe the
state before this verification. Production remains unchanged.
