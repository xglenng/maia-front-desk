# Artist payment processor selection (sandbox branch)

Production remains unchanged. Enable `MAIA_ARTIST_PAYMENT_PROCESSORS_ENABLED=true` only in isolated Square staging after migration 0042. Square remains restricted to sandbox by application policy. This branch is not production-ready until real sandbox invoice payment/refund and webhook tests complete.

Owners choose an artist, authorize a payment-only Square OAuth connection, and save an active seller location in Settings → Payments. Stripe uses the existing studio Connect account. Calendar credentials remain separate. Existing invoices and deposits keep their original processor/merchant bindings when preferences change. Maia subscription billing is unchanged.

Square invoices use Orders + Invoices APIs, manual sharing, and no automatic charge. Payment and refund state is fetched from Square rather than trusting webhook claims. Full refunds are owner-only, idempotent, and retain pending/review states on uncertain outcomes. Partial refunds and Square counter card entry are outside this change; use Square invoices. New external-calendar Stripe deposits fail closed pending explicit support; Stripe invoices remain available.

Migration 0042 is additive except for extending the invoice status constraint. It preserves existing Stripe rows. Tested against disposable PostgreSQL databases. Rollback: disable the feature flag first; retain tables/columns and original seller credentials while Square history or pending refunds exist. Do not drop financial history or apply this migration to production without approval.

Optional combined staging Stripe tests require `MAIA_STAGING_STRIPE_SANDBOX=1`, `MAIA_STRIPE_CONNECT_ENABLED=true` and a dedicated `sk_test_` key. The staging guard rejects live keys. Store keys only in ignored environment files or the isolated staging service; never commit them.
