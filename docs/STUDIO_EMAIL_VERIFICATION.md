# Studio owner email verification

New self-service studios must verify their owner email before subscription checkout. They must then complete card-backed Stripe trial checkout before using Maia, messaging setup/activation, or outbound studio messages. Existing studios retain access without being marked as email-verified: they have no row in `studio_email_verifications`.

Signup creates the pending verification record in the same transaction as the studio. A verification email is attempted immediately after commit. Delivery failures do not lose the account; the authenticated owner can resend. Only verification, trial checkout, sign-out and help remain available until a verified, active or trialing subscription has a saved card. Page navigation and protected APIs enforce this gate; ordinary setup/dashboard/client/booking features remain locked. The verification page is public so an owner can open an email on another device, but resending requires the signed-in owner and never accepts a destination email or tenant supplied by the browser.

Tokens are cryptographically random, hashed at rest, expire after 30 minutes and redeem atomically once. The link uses a fragment and the page removes it from the address bar; it has no-referrer/no-index metadata. Opening the page does not redeem the link: the owner presses Verify email, avoiding automatic consumption by link scanners. The token binds the original email, owner and organization. Changed email addresses and inactive credentials fail verification. Resends have a one-minute atomic cooldown and five attempts per owner per hour; redemption has a shared 120/hour ceiling. A resend supersedes the old token. Ambiguous provider failures retain the token in case the email was delivered.

Verification emails use the existing Resend sender/key and the canonical billing app origin (falling back to the app origin). Isolated staging disables real delivery. STOP/HELP/START compliance handling remains available; unverified studios cannot initiate ordinary customer messages or AI replies. No change enables AI auto-send or modifies draft settings.

## Deployment and rollback

1. Verify production recovery availability and migration history through 0045.
2. Obtain explicit authorization for additive migration **0046_studio_email_verification**. It creates one new table with a composite owner/tenant foreign key. It does not update or backfill existing accounts, billing records, conversations, or artist settings.
3. Apply with the release-specific reviewed runner `scripts/render-email-verification-migrate.cjs --apply`, with its approval environment switch. The runner pins the production target, preserves every historical journal entry, and uses a transaction with short lock/statement timeouts.
4. Deploy the application after the migration. Confirm Resend sender/key configuration without exposing their values, then read-only verify draft mode and grandfathering of existing studios. Do not create live synthetic studios or send test emails to customers.

Rollback: the new table can remain in place when reverting the application; do not delete verification evidence or rewrite migration history. Reverting to an older application removes enforcement for new studios, so suspend signup while diagnosing a rollback. The migration does not require a destructive down migration.

## Validation

Unit/security suite, TypeScript checks, Next.js build, and disposable PostgreSQL integration tests cover signup, tenant isolation, grandfathering, blocked provider actions, expiry, single use, concurrent resends, changed email, failed delivery and composite foreign keys. Signup, welcome email, billing authorization and password reset regressions run separately against disposable PostgreSQL. All test provider requests are mocked; no live delivery is claimed by these checks.

## Access gate follow-up

The initial email-only release allowed ordinary setup and dashboard access. The follow-up closes that gap on browser navigation, protected JSON/multipart APIs, custom logo/usage routes, public booking requests, and shared outbound/AI entry points. Unverified owners return to `/verify-email`; verified owners without a valid card-backed subscription return to `/settings/billing`. Staff see an owner-setup notice. Existing studios without a verification row remain exempt and do not depend on Stripe availability for base access.

Checkout explicitly collects a card. Access checks validate tenant metadata, plan prices, subscription status/trial expiry, customer binding and the saved card's ownership and mode. Stripe failures fail closed for new studios. Results cache for five seconds; email verification is checked fresh. Checkout return polls the session until entitlement confirmation and then opens Maia. Selected plan/AI options are preserved through the verification email. No additional migration is required.

The obsolete dashboard verification banner and duplicate invoice navigation item were removed. These checks use mock providers and disposable databases; they do not create a live subscription or send customer messages.
