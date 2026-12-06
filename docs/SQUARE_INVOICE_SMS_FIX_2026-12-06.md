# Square invoice SMS URL validation

The SMS eligibility and send guards previously accepted only Stripe URLs even for Square invoices. Both now use one processor-aware URL validator. Square URLs must use HTTPS, an allowed Square invoice host/path, and the configured environment matching the invoice snapshot. Stripe invoices retain their Stripe-only allowlist. Client consent, assigned sender readiness, tenant checks, opt-out handling, and send deduplication are unchanged.

The existing compact v2 encrypted Maia share link remains the sole URL in the SMS. The share page uses the invoice organization's public name and active logo for its HTML and Open Graph preview, and routes Square invoices to Square. This is a compact authenticated link, not a new URL-shortening service. Phone messaging apps control whether a rich preview appears.

Validation: production-mode and sandbox-mode isolated PostgreSQL/provider-mocked tests include Square SMS with an injected sender (no Twilio call), one compact link, branded HTML and Open Graph image/title, tenant isolation, and duplicate-send prevention. URL unit cases reject spoofed hosts, insecure URLs, credentials, unexpected ports, wrong paths, processor mismatches, and cross-environment Square URLs. Existing invoice regressions, typecheck and build are run before release. Embellished Studios' configured public name and publicly served logo were inspected read-only.

No database migration or environment change is required. Rollback is the previous Render deployment. No live invoice SMS or payment is sent during verification.
