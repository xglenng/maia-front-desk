# Branded invoice domain

`MAIA_INVOICE_PUBLIC_URL` selects the public origin for short invoice links, legacy share-link generation, and Open Graph image URLs. It falls back to `NEXT_PUBLIC_APP_URL` in environments without a dedicated setting. Only HTTPS is accepted outside localhost, and URL credentials are rejected. The invoice page renders the studio image with a same-origin relative path so the existing restrictive image CSP works on both production aliases.

Production uses `https://app.maia.gavakatasoftware.com`, already routed to the app with working HTTPS. Provider callback/webhook URLs and `NEXT_PUBLIC_APP_URL` remain unchanged. Existing Render links remain valid; newly generated invoice links use the branded domain. No migration or DNS changes are required.

Checks: production and sandbox invoice regression suites (32 checks each), focused origin/token unit cases, TypeScript, and production build. Browser verification covers the real Embellished Studios short-link page and loaded logo on the branded hostname. No SMS resend is required for this domain-only change.

Rollback: restore the prior optional invoice-origin setting and deployment. Both hostnames should continue routing to the app so already-sent URLs work.
