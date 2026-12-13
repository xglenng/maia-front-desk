# Email setup account safety

Welcome and verification emails share the configured `MAIA_BILLING_APP_URL`
origin, falling back to `NEXT_PUBLIC_APP_URL` for installations without a billing
origin. Production uses https://app.maia.gavakatasoftware.com.

New welcome links open `/setup-account?owner=<id>`. This identifier is a navigation
hint, never a credential or tenant authorization. The page checks the authenticated
owner before entering setup; a mismatch requires an explicit sign-out. Sign-in
returns retain the intended owner and validated plan selection. Normal server
access checks still require verification and a card-backed trial for new studios.
Existing studios retain their current access policy.

Verification links also include the intended owner. Older token-only links get an
explicit account-mismatch response when their valid token belongs to another
signed-in owner. A mismatch does not consume the token, switch accounts, or mark
verification complete. Signing out is an explicit user action; the token stays in
the fragment while reopening verification and is removed on page initialization.

Previously delivered emails cannot be rewritten. Persisted retry payloads remain
unchanged to preserve provider idempotency. No migration or production data update
is needed. Roll back the application commit if necessary; database state and
existing subscriptions are unchanged.
