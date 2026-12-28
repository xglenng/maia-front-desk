# Private platform dashboard

`/platform` lists artist profiles across studios, monthly AI runs/tokens/estimated cost, SMS/MMS usage and estimated SMS segments, and each studio's current subscription from Stripe. Plans are studio subscriptions, not separate per-artist charges. The list supports search, month selection, pagination, and refresh. Provider billing lookup failures are explicitly unavailable, not interpreted as free subscriptions.

The dashboard reuses `/api/usage?scope=platform` and the existing `PLATFORM_ADMIN_USER_IDS` authorization. Both the server-rendered page and billing API require an authenticated user whose exact ID is on that server-side allowlist. Other studio owners and artists cannot access platform reports. `/api/platform/access` controls whether Settings shows the link; hiding the link is not the security boundary. Responses are private/no-store and the page is marked noindex.

Stripe plan lookups are limited to 25 requested studios, use bound UUID database parameters, and run at most four provider lookups concurrently. Customer and subscription metadata must match the studio. The UI requests plans only for the visible page of artists. No message bodies, card data, tokens, or Stripe credentials are returned to the dashboard.

## Requested operator

The owner specified `garrett@gavakatasoftware.com`. On November 28, 2026, the owner authorized behind-the-scenes provisioning of a dedicated platform-only account with no studio or subscription. Migration 0040 and the operator tooling below support that account. Production access is restricted to its exact UUID through `PLATFORM_ADMIN_USER_IDS`; no studio-owner account is elevated. Never authorize by a user-supplied email, role, query parameter, or arbitrary organization ID.

The original studio-linked dashboard requires no migration; dedicated tenantless admin accounts require migration 0040 below. Deploy the code and apply the exact account allowlist only with production authorization. Removing the ID revokes platform access without affecting normal studio access. The dashboard does not modify subscriptions, clients, artist profiles, or provider registrations.

Focused tests verify denied anonymous/owner/artist access before cross-tenant reads, input bounds, absent-admin fail-closed behavior, Stripe tenant metadata, ambiguous subscriptions, and unavailable-provider behavior. TypeScript and the production build are also checked. Usage retains the existing definitions and estimates; no additional charges or usage enforcement are introduced.

## Platform-only account provisioning

Migration `0040_platform_admin_accounts.sql` permits a NULL studio only for `PLATFORM_ADMIN`; all other users retain required studio membership through a CHECK constraint. Identity resolution opts into this account type only at the platform dashboard, platform APIs, platform-scoped usage and session endpoint. Studio APIs cannot resolve this identity. Existing sign-in and password-reset flows are reused; no public admin signup exists. The session gate sends this account directly to `/platform` and skips studio notifications/navigation.

Set `PLATFORM_ADMIN_USER_IDS` to the exact UUID, then run `node --import tsx scripts/maintenance/create-platform-admin.ts` with `PLATFORM_ADMIN_PROVISION_ID`, `PLATFORM_ADMIN_PROVISION_EMAIL`, and `PLATFORM_ADMIN_PROVISION_NAME` on the authorized target. Provisioning refuses to convert existing studio accounts and never creates an organization, artist, Stripe customer or subscription. It stores a random unusable password hash; request the existing password-reset email so the owner chooses their password. Tokens and passwords must never be printed.

Apply this migration transactionally with a short lock timeout after local PostgreSQL tests. Rollback: first revoke the allowlist and deactivate the platform credentials. Keep the migration if preserving platform accounts; reverting the nullable column requires separately removing all tenantless accounts and their auth records before dropping the check and restoring NOT NULL. Existing studio records require no changes. Old application builds deny tenantless users through their organization join, so application rollback remains fail-closed.

## Artist rows and details

The platform list uses compact artist rows and a native dialog for detailed monthly usage and the studio subscription. Each row shows the studio signup owner’s current login email, selected from the welcome-email signup owner when available, or the earliest OWNER account for legacy studios. Email history is not stored, so this is not an immutable record of an address before later account changes. Emails are returned only by the platform-admin plans endpoint for the requested, bounded studio IDs and remain available even when Stripe lookup fails. Ordinary studio usage responses do not expose signup emails.

Platform navigation includes a dashboard link and sign out. Tenantless platform administrators use an account settings modal for appearance and sign-in details; studio operators retain studio dashboard and settings links. Signing out uses the existing same-origin session DELETE endpoint and clears only the current session.
