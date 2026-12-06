# Invoice SMS short links and readable deadlines

SMS and the authenticated invoice-share action now issue `/i/` links with a fixed 43-character token. The token carries an opaque invoice UUID plus a 128-bit authentication tag, using the existing compliance key with HMAC domain separation. Authentication binds the tenant, invoice and current payment reference. The public handler only uses an untrusted UUID to find a candidate; it authenticates the candidate before exposing data or contacting a payment provider. No database schema, environment, or DNS changes are required.

The short route renders the existing branded invoice page directly, preserving the studio logo, Open Graph metadata, processor validation, Stripe embedded payment support, no-store and referrer controls. Legacy encrypted share URLs still work. Links remain valid only for supported invoice states and the original payment reference; the due date is not link expiration.

SMS due dates now use the organization's timezone, with a readable month/day/year, local time, and timezone abbreviation. Invalid timezone configuration safely falls back to UTC. No business timezone is hardcoded.

Validation covers malformed/tampered tokens, key changes, tenant/invoice/payment binding, legacy links, Square production and sandbox branded short-page rendering, Stripe invoice and embedded regressions, retry deduplication, and local date formatting. Typecheck and Next production build are run before release. The requested live test resends the existing $1 Square invoice #000229 to Garrett's authorized number; no payment is initiated.

Rollback: redeploy the previous release. Legacy links remain supported in this release. Newly sent `/i/` URLs require this route to remain deployed, so prefer a forward fix preserving short-link support over rollback after messages have been sent. No data migration needs rollback.
