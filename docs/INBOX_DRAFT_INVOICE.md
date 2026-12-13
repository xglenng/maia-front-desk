# Inbox Draft invoice

Reply → + → Draft invoice selects an active service owned by the conversation artist. Review amount fetches the authoritative current price (or matching saved estimate) and validates NONE/FIXED/PERCENT deposits. Quote-priced services require a saved estimate. Preparing requires the reviewed fingerprint to still match.

No-deposit services reuse invoice CREATE/ISSUE with a deterministic organization/conversation/service/revision/amount key. Square must be the artist's configured invoice processor. Existing invoice authorization, account binding, retries and short share links apply. Square uses SHARE_MANUALLY and automatic_payment_source NONE; this action never calls invoice delivery, collects payment, or sends the composer. It creates a payable Square invoice and puts its link into an editable unsent reply.

Deposit services require an already approved, matching PAYMENT_PENDING appointment with an unpaid Square deposit. Reuse the existing appointment deposit checkout request to preserve verified-payment confirmation and avoid a duplicate standalone invoice. This branch prepares the existing Square deposit payment link rather than a second Square Invoices object. Confirmed/paid bookings and services whose deposit changed require review. The UI does not approve or alter appointments.

Tenant/artist/client scope comes from authenticated conversation access; supervised artists retain the existing owner-approval restriction. Draft mode and open conversation are required. No database migration or provider configuration change.

Validation: unit pricing/error cases; disposable PostgreSQL with mocked Square tests covers invoice creation/issue retries, stale review, foreign tenant/service, no customer messages, and deposit-before-approval rejection. Existing Square payment tests cover deposit confirmation. Do not use a live invoice or a live charge to test this UI.
