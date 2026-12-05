# Artist payment processor selection (sandbox branch)

Production remains unchanged. Enable `MAIA_ARTIST_PAYMENT_PROCESSORS_ENABLED=true` only in isolated Square staging after migration 0042. Square remains restricted to sandbox by application policy. This branch is not production-ready until real sandbox invoice payment/refund and webhook tests complete.

Owners choose an artist, authorize a payment-only Square OAuth connection, and save an active seller location in Settings → Payments. Stripe uses the existing studio Connect account. Calendar credentials remain separate. Existing invoices and deposits keep their original processor/merchant bindings when preferences change. Maia subscription billing is unchanged.

Square invoices use Orders + Invoices APIs, manual sharing, and no automatic charge. Payment and refund state is fetched from Square rather than trusting webhook claims. Full refunds are owner-only, idempotent, and retain pending/review states on uncertain outcomes. Partial refunds and Square counter card entry are outside this change; use Square invoices. New external-calendar Stripe deposits fail closed pending explicit support; Stripe invoices remain available.

Migration 0042 is additive except for extending the invoice status constraint. It preserves existing Stripe rows. Tested against disposable PostgreSQL databases. Rollback: disable the feature flag first; retain tables/columns and original seller credentials while Square history or pending refunds exist. Do not drop financial history or apply this migration to production without approval.

Optional combined staging Stripe tests require `MAIA_STAGING_STRIPE_SANDBOX=1`, `MAIA_STRIPE_CONNECT_ENABLED=true` and a dedicated `sk_test_` key. The staging guard rejects live keys. Store keys only in ignored environment files or the isolated staging service; never commit them.

## Verification on December 5, 2026

- Real Square sandbox OAuth completed with invoice permissions. Browser selector saved the synthetic artist's Square location independently of calendar configuration.
- A $1 invoice created from the Maia UI was published, paid with Square's official test card on the hosted invoice page, and marked Paid by an actual webhook. The owner full-refund action returned Pending, then authoritative reconciliation recorded Refunded with 100 cents and a Square refund ID.
- Phone-only invoice issued and cancelled through actual Maia routes against Square sandbox. No customer SMS/email was sent. Square requires payer email or phone even with manual delivery. Draft payer contact refresh uses Square's documented clear-and-reassign sequence; temporary hosted invoice URLs include `app.squareupsandbox.com`.
- Historical sandbox deposit fully refunded using its original scheduling connection, even with the new payment-only connection selected. Pending/completed, failure, timeout, duplicate request, wrong-tenant, wrong-merchant, and historical routing cases have local database integration coverage.
- Stripe test key authenticated in test mode. A synthetic $1 Stripe invoice was finalized, paid using `pm_card_visa`, and fully refunded. This is a provider regression exercise; Stripe Connect account onboarding was not repeated. Stripe invoice route regression runs separately against PostgreSQL with mocked provider responses.
- Focused payment integration suite: 15 passed, no skips. Staging safety/bootstrap/guard suite: 18 passed, one platform-specific socket test skipped. TypeScript and Next production build checked separately. There is no repository lint script.
- Broad suite with disposable PostgreSQL: 522 passed, 3 failed, 37 opt-in integration tests skipped. The same three failures reproduce at pre-change commit `a746126`: browser API source guard (`appointment-client`), compliance campaign-preview source assertion, and HELP/hosted-checkbox source assertion. They are not claimed fixed or green by this work.

No main merge, production deploy, production migration, live credential change, real payment, or live customer messaging was performed. Dedicated test credentials remain private and uncommitted.

Final deployed runtime commit: `c68c8c1` on isolated staging. Subsequent branch commits add tests only. Browser verification confirmed Refunded/Amount refunded in Maia and an active branded landing page showing “Secure payment through Square” with its allowed sandbox payment link. The active preview invoice was cancelled after inspection.
