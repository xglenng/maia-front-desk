# Existing Starter AI add-on purchase

Existing Starter owners can select Add AI on the billing page, then review and
confirm `/settings/billing/ai`. The old card-setup redirect no longer discards an
existing subscriber's selection. Existing subscribers requesting Starter + AI are
routed to the review instead of another trial or subscription.

The authenticated, owner-only API derives the organization from the session. It
requires exactly one customer and current tiered Starter subscription, matching
Stripe mode, prices, quantities and metadata. Canceled, scheduled, ambiguous and
pending changes fail closed. Existing legacy subscriptions are not converted.

GET is read-only. POST requires the fingerprint of the reviewed subscription and
runs under the existing per-organization billing advisory lock. Duplicate
confirmations do not create another AI item. The configured $50/month price is
validated before updating the original subscription. Starter stays $30/month;
consent remains excluded. Successful updates clear only that studio's feature cache.

No proration or immediate invoice is requested: AI is available immediately and the
$80 monthly total applies at the existing trial end/next renewal. Trial end, billing
anchor, saved payment method, draft mode and owner-review settings are unchanged.
The confirmation page explicitly discloses this policy before purchase. No trial
extension or additional subscription is created. No migration is required.

Sandbox tests use test-only credentials, a synthetic studio and a disposable
PostgreSQL database with customer-message providers blocked. Final browser purchase
confirmation is performed by the user when browser policy requires handoff.
