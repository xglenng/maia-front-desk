# Maia subscription checkout

The owner signup flow now opens `/settings/billing`. This is platform subscription billing for Gavakata Software LLC, separate from each studio's Stripe Connect account used for client invoices. All billing API routes require the authenticated studio owner and enforce same-origin and tenant checks.

## Offer

Handout code: **MAIA3MONTHS** (case insensitive). Enter it on Maia's subscription page before opening Stripe, not in Stripe's coupon field. It replaces the standard 30-day trial with an introductory end date three calendar months after the studio first claims the offer at checkout. Month ends clamp to the last valid day. Stripe displays the exact trial end and selected plan’s monthly recurring charge before confirmation. This code is implemented by Maia as a subscription trial, not as a Stripe coupon. It covers the Maia subscription fee, not independent payment processing or telecommunications charges.

The code only works when `MAIA_THREE_MONTH_PROMO_ENABLED=true`. A studio with any prior subscription goes to the billing portal and cannot obtain another introductory subscription through this endpoint. An existing checkout must use the same offer; it cannot silently change terms. Studios whose previously claimed introductory period has almost elapsed require support review rather than receiving a shortened or invalid trial unnoticed. The public code can be shared; it is not a private access credential or a per-person redemption limit.

## Activation requirements

Configure the platform Stripe account, not a studio's connected account:

- `STRIPE_SECRET_KEY`: the platform's Stripe key, through the hosting secret manager.
- `MAIA_BILLING_APP_URL`: the exact HTTPS app origin for subscription returns; falls back to `NEXT_PUBLIC_APP_URL`. This lets billing return to the custom app domain without changing other integration URLs.
- `MAIA_STRIPE_PRICE_ID`: legacy Starter fallback: active, licensed, $69 USD/month recurring Price in the same Stripe mode. The tier-specific keys below take precedence.
- `MAIA_STRIPE_PORTAL_CONFIGURATION_ID`: the platform customer portal configuration with subscription cancellation and payment-method management enabled.
- `MAIA_BILLING_ENABLED=true`: explicit enablement for live-mode checkout.
- `MAIA_THREE_MONTH_PROMO_ENABLED=true`: enable the code.

The existing `MAIA_STRIPE_TRIAL_TEST_PRICE_ID` remains a test-mode fallback. Live keys cannot use that fallback. No live Stripe objects or subscriptions were created during development. Production configuration and deployment require explicit approval under AGENTS.md.

Stripe Checkout collects the payment method and the customer's subscription confirmation. Missing-payment-method trial end behavior is cancellation. Configure the Stripe customer portal to allow cancellation/payment-method management and configure Stripe's trial reminders/receipts. Existing subscribers use that portal. Stripe remains the subscription state source; this change does not introduce a subscription-based application access gate or a local billing ledger. Future paid-access enforcement needs separately designed signed webhook synchronization and entitlement handling.

The introductory end date is stored in Stripe customer metadata and read directly on retries, so an old billing customer still receives a new full offer when first claiming it, but repeated claims cannot restart it. The session advisory lock, customer idempotency key, checkout reuse, and checkout idempotency key prevent routine duplicate requests from opening multiple subscriptions. Uncertain or ambiguous provider state fails rather than granting an additional trial.

## Verification and rollback

Policy tests cover live enablement, price-mode isolation, offer validation, and month-end trial dates. Provider-fake tests cover offer replacement, checkout reuse, existing-subscriber routing, tenant metadata, and failure cleanup. Route tests cover unauthenticated access, artist access, foreign tenants, and malformed offers. A disposable PostgreSQL integration test verifies concurrent checkout serialization. No real payment was initiated.

No database migration is needed. Disable `MAIA_BILLING_ENABLED` to stop new live checkout creation; this does not cancel subscriptions already created in Stripe. Reverting application code likewise does not cancel existing subscriptions. Manage those explicitly in Stripe.

## Production activation — November 28, 2026

Authorized by the owner in chat. Platform Stripe account `acct_1USle3RqwTJ64D0L` was confirmed live and charge-enabled. Created Maia Studio product `prod_ViMuuedTDB25E9`, monthly USD 6900 Price `price_1UgwAkRqwTJ64D0Lmbo5yKuS`, and portal configuration `bpc_1UgwAkRqwTJ64D0LDkSzbdHn` with payment-method updates, invoice history, and end-of-period cancellation.

Configured the production Render service `srv-dbd4k6qvcj2c73es2n30` with that Price and portal, live billing and the offer enabled, and subscription-only return origin `https://app.maia.gavakatasoftware.com`. Other integrations' origin configuration was preserved. No customer subscription or charge is created by this configuration work. Deployment and checkout verification are recorded in the activation report in chat.

## Three-tier signup

Signup and subscription billing now share the website's plan catalog:

| Tier | USD/month | SMS segments/month | AI replies/month |
| --- | ---: | ---: | ---: |
| Starter | 69 | 500 | 2,000 |
| Professional | 129 | 1,500 | 5,000 |
| Premium | 249 | 4,000 | 15,000 |

`MAIA_STRIPE_STARTER_PRICE_ID` (with the legacy Starter fallback), `MAIA_STRIPE_PROFESSIONAL_PRICE_ID`, and `MAIA_STRIPE_PREMIUM_PRICE_ID` map the plan keys to platform Stripe Prices. The server validates the selected Price's amount, monthly interval, currency, mode, and active status. Client-provided Price IDs or amounts are never used. The signup selection and offer code carry into billing. `MAIA3MONTHS` replaces the 30-day trial for every tier and uses the same studio-wide, durable trial end, so changing tiers cannot restart it.

An open checkout with the same plan and offer is reused. Changing the selected plan or offer expires the prior checkout before opening a replacement. If the prior checkout completed or cannot be safely expired, replacement is blocked for review. Existing subscribers are sent to the customer portal rather than silently subscribing to another plan. Plan keys are recorded in Checkout and subscription metadata for reporting.

The tier allowances are displayed to match the website. This release does not add automatic usage enforcement, overage charges, or subscription access gates; those remain separate billing/entitlement work. No existing subscription price is changed.

Live tier Prices configured for this rollout: Starter `price_1UgwAkRqwTJ64D0Lmbo5yKuS`, Professional `price_1UgwQYRqwTJ64D0LwHgyP3y0`, Premium `price_1UgwQZRqwTJ64D0L4MqF9xb3`.
