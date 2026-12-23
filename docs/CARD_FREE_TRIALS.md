# Card-free trials and invited pilot passes

New signups record their selected plan and AI add-on without creating a Stripe customer, subscription, or Checkout Session. Completing studio-owner email verification starts exactly one 30-day trial. Resends, repeat verification, and sign-ins never restart it. New artists default to draft mode. Existing artists and existing studio subscriptions are unchanged.

At expiration, authenticated users retain permitted record reads; AI, outbound messaging, and booking/payment mutations require active access. Owners can subscribe or redeem an invited pass. Data is not deleted. Existing un-enrolled studios retain the prior access and subscription rules; this migration deliberately does not backfill old accounts, including accounts already awaiting card setup.

## Invite-only passes

An existing authorized platform operator can issue a pass from the platform studio dashboard. Choose an enrolled studio, plan/add-on, and expiration within 179 days. The random code is displayed once and stored only as a SHA-256 digest. Delivery is manual; issuing a pass sends no email or customer message. Only an active, verified owner of the designated studio can redeem it. Redemption is idempotent, limited to ten attempts per studio per hour, and cannot be transferred to another studio. Operators can list metadata or revoke a pass; raw codes cannot be retrieved. Expiration and revocation remove pilot access immediately on the next authorization check. Starter plus AI still excludes consent forms.

A pass does not cancel an existing paid Stripe subscription or stop its charges. Existing subscriptions must continue to be managed through their existing Stripe workflow.

## Subscription checkout

Card entry is optional during free access. If subscribed early, billing begins at the original trial/pilot end, not thirty days after checkout. Checkout uses Stripe `trial_end` when at least 48 hours remain, or a future `billing_cycle_anchor` with `proration_behavior: none` for the final 48 hours. After access expires, checkout grants no second trial. Existing subscription management and add-on flows remain unchanged.

Stripe documents the no-proration anchor behavior at https://docs.stripe.com/payments/checkout/billing-cycle.md?ui=checkout-form. Tests inspect mocked provider parameters; no real or sandbox payment is made by this release's automated checks. Existing service usage/accounting rules and channel compliance requirements remain in force; this change adds no new trial-specific usage quota.

## Deployment order and rollback

1. Review migration `0047_card_free_trials.sql` and confirm production is on journal entry 0046. Back up using the established database process.
2. Obtain explicit approval before applying production migration or deploying. The guarded runner is `scripts/render-card-free-trial-migrate.cjs`; production application additionally requires `MAIA_APPROVED_CARD_FREE_TRIAL_MIGRATION_0047=1`. Do not use database reset/push commands.
3. Apply additive migration 0047 before deploying the app. The runner uses an advisory lock and journal checks, preserves prior entries, and supports repeat verification.
4. Deploy the app branch and website branch together. No new environment variables are needed for trials or passes. Existing Stripe and platform-operator configuration is reused.
5. Smoke-test a designated test account: selected plan, email verification, no-card unlock, billing end date, pilot isolation and expiry. Keep draft mode; do not send messages or confirm bookings.

Rollback application code first and leave the additive tables/journal in place. Do not drop trial or pilot records. The previous app requires card-backed access for new accounts; an application rollback can therefore gate newly enrolled trial studios until the forward fix is restored. Existing subscriptions are unaffected. Prefer a forward fix if new trial studios have already enrolled.

## Release validation

- `npm test`: 614 passed, 50 optional environment-dependent tests skipped; no failures.
- `npm run typecheck` and `npm run build`: passed. The repository has no separate lint script; Next build completed its configured checks.
- Disposable PostgreSQL: new trial/pilot/migration suite (2 tests), existing studio-access suite, email-verification suite, and billing-feature suite all passed. Provider calls were mocked or blocked; the fixtures created no customer messages, bookings, charges, or actual pilot invitations.
- Local built-app browser check: synthetic Starter + AI owner unlocked without a card; selected plan, exact trial end, consent exclusion, mobile billing layout, expired guidance, and preserved read-only dashboard verified. Website pricing was checked in the ChatGPT browser.

Optional skipped suites were not silently treated as passes. No production database, deployment, messaging configuration, or subscription was modified during validation.
