# Tiered trial billing

New subscriptions receive a 30-day trial. A payment method is required at Stripe checkout. The displayed $0/month applies only during that trial.

| Plan | Monthly USD | Consent forms | AI |
| --- | ---: | --- | --- |
| Starter | 30 | No | Optional +50/month |
| Professional | 69 | Yes | Optional +50/month |
| Premium | 129 | Yes | Included |

Starter with AI is $80/month; Professional with AI is $119/month. Premium cannot purchase the redundant add-on. Website, scheduling, invoices, invoice emails and manual SMS are included in all tiers. Processing fees are separate; messaging allowances are measured in SMS segments.

## Release configuration

Create new active live USD monthly licensed Stripe prices for the three base plans and the $50 AI add-on. Preserve old prices and subscriptions. Configure the base price IDs using the existing billing variables and set `MAIA_STRIPE_AI_ADDON_PRICE_ID`. Set `MAIA_TIERED_BILLING_STARTS_AT` to the agreed ISO UTC rollout instant. New checkout remains disabled without that rollout flag. No database migration is required.

Production catalog creation, configuration and deployment require explicit approval. These changes do not migrate existing subscriptions or extend existing trials. Existing subscribers continue through the Stripe billing portal.

## Access and compatibility

Verified subscription metadata, tenant ownership, mode, price IDs, amounts, cadence and quantities determine paid feature access. Existing studios created before the rollout retain legacy access unless they have a new catalog subscription. New studios without a verified subscription cannot use paid AI or create service consent forms. New self-service studios must now verify email and complete card-backed checkout before accessing studio setup or operational features. Existing studios retain access.

SMS consent collection is distinct from paid service consent forms. Signed form history and access to existing forms remain available. Starter plus AI does not unlock service consent forms. Feature checks cache results for 30 seconds; Stripe customer-search propagation can also delay activation. Provider failures fail closed for new paid access.

## Validation

Full unit suite: 591 passed, 46 skipped, zero failures. TypeScript checks and Next.js production build passed. Disposable PostgreSQL billing concurrency and tenant/feature authorization suites passed separately. Checkout tests mock Stripe; an actual hosted Stripe checkout with the new catalog has not been completed. Mobile selection was checked at 390px with no horizontal overflow. No customer messages, live charges or production pricing changes were made.
