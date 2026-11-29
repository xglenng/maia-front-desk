# Private platform dashboard

`/platform` lists artist profiles across studios, monthly AI runs/tokens/estimated cost, SMS/MMS usage and estimated SMS segments, and each studio's current subscription from Stripe. Plans are studio subscriptions, not separate per-artist charges. The list supports search, month selection, pagination, and refresh. Provider billing lookup failures are explicitly unavailable, not interpreted as free subscriptions.

The dashboard reuses `/api/usage?scope=platform` and the existing `PLATFORM_ADMIN_USER_IDS` authorization. Both the server-rendered page and billing API require an authenticated user whose exact ID is on that server-side allowlist. Other studio owners and artists cannot access platform reports. `/api/platform/access` controls whether Settings shows the link; hiding the link is not the security boundary. Responses are private/no-store and the page is marked noindex.

Stripe plan lookups are limited to 25 requested studios, use bound UUID database parameters, and run at most four provider lookups concurrently. Customer and subscription metadata must match the studio. The UI requests plans only for the visible page of artists. No message bodies, card data, tokens, or Stripe credentials are returned to the dashboard.

## Requested operator

The owner specified `garrett@gavakatasoftware.com`. A read-only production account lookup on November 28, 2026 did not find a login for that address. No other account was granted platform access. After the owner creates/signs into the intended account, resolve its exact existing user ID and configure `PLATFORM_ADMIN_USER_IDS` to that ID only. Do not authorize by a user-supplied email, role, query parameter, or arbitrary organization ID.

No database migration is required. Deploy the code and apply the exact account allowlist only with production authorization. Removing the ID revokes platform access without affecting normal studio access. The dashboard does not modify subscriptions, clients, artist profiles, or provider registrations.

Focused tests verify denied anonymous/owner/artist access before cross-tenant reads, input bounds, absent-admin fail-closed behavior, Stripe tenant metadata, ambiguous subscriptions, and unavailable-provider behavior. TypeScript and the production build are also checked. Usage retains the existing definitions and estimates; no additional charges or usage enforcement are introduced.
