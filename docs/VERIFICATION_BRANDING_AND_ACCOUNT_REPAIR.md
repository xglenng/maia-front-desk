# Verification presentation and scoped account repair

Prepared changes:
- Branded multipart HTML/text verification email, with the existing Maia PNG logo, coral action button, plain URL fallback, and 30-minute/single-use/browser guidance. Token/account query and fragment stay unchanged.
- Matching responsive verification page; existing account-mismatch checks, resend cooldown, and verification behavior are preserved.
- Dashboard trial/pilot banner follows sidebar offsets (248px desktop, 64px tablet, zero on mobile); billing links have a 44px touch target.
- Earlier checkout-required accounts no longer receive the false "trial has ended" message. Active free access has a no-card return link on the voluntary card page.

Live read-only diagnosis for garrettglenn86@gmail.com:
- Created and verified December 13, 2026, before rollout.
- No studio_trials row. Live Stripe has no subscription; the most recent unpaid checkout selects Starter without AI.
- The initial diagnosis was read-only. The user subsequently approved Starter + AI enrollment, stale checkout expiration, and draft mode on December 23, 2026.

## Approved named-account repair (December 23, 2026)

Run scripts/render-enroll-card-free-account.cjs only on its pinned production service with MAIA_APPROVED_CARD_FREE_ACCOUNT_ENROLLMENT set to the exact named email. The script checks the expected owner and studio IDs, active credentials, completed email verification, no existing local trial, one owner artist, no Stripe subscription history, and matching Starter/no-AI open checkouts. It shares the billing advisory lock.

It expires only unpaid open matching Checkout Sessions, creates a one-time 30-day Starter + AI trial from execution time, and sets only the owner's artist profile to DRAFT. Other studios are untouched. It does not create a payment, cancel a subscription, send a message, issue a pilot pass, or restart an existing trial.

The database transaction rolls back on failure. External checkout expiration is not transactional: if a later database operation fails, an expired unpaid checkout stays expired and may be recreated through the normal billing flow. Never blindly retry without checking the local trial row and current billing state.

No new schema migration is required. Deploy presentation/message fixes and apply the separately approved repair; no bulk backfill is proposed.

## Validation

- npm test: 617 passed, 51 optional suites skipped, zero failures.
- Typecheck and production build passed.
- Disposable PostgreSQL: scoped repair, verification delivery/security, and card-free signup/migration suites passed (4 tests total). Stripe and email calls were mocked; no messages or payments were sent.
- Local browser: branded mobile email, dark mobile verification screen, real synthetic verification-to-dashboard flow, selected Starter + AI retention, DRAFT health, billing-link navigation, and unobstructed hit targets at widths 1200/800/390 checked. Light and dark appearances checked.
- HTML rendered in a browser; actual delivery/rendering in Apple Mail/Gmail has not been exercised for the new template.
