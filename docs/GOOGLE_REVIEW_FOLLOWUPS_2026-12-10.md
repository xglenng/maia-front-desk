# Artist Google review follow-ups

Existing per-artist settings and completed-appointment queue jobs are reused. Settings → Automations & review requests now exposes the Google review URL and message even while disabled, explains draft mode and completion gating, and offers a two-hour delay alongside the existing 24/48/72/168-hour options. Existing settings and defaults remain unchanged; no artist is enabled automatically.

For DRAFT mode, the review worker prepares an unsent inbox draft instead of delivering SMS. Appointment completion, artist configuration, client SMS opt-in, and takeover status are checked. The existing sender still enforces scoped SMS consent and sender approval at explicit delivery. An existing pending draft is preserved with bounded retries. Manually booked clients without chat history receive a draft-only SMS conversation with no outgoing message. Draft claims validate the current appointment completion and configured URL/message, so cancellation, no-show, disabling follow-ups, changed completion, opt-out, or takeover prevents sending stale requests. Duplicate queue scheduling and draft preparation are idempotent for the completion. Assisted-mode delivery retains its existing sender checks, with a final draft/takeover guard added.

The URL is entered by the artist; Maia does not invent a Google Business Profile link. Use Google Business Profile → Ask for reviews. No customer messages or external provider requests were sent during tests.

## Database rollout

`0045_review_followup_two_hours.sql` extends only the artist timing constraint to permit 2 hours. Existing rows/defaults are preserved. The migration was exercised against the old constraint in disposable PostgreSQL; settings API save at 2 hours succeeds, invalid timing fails, and cross-tenant writes fail. Production migration and deployment require explicit approval. Apply the migration transactionally before deploying the UI/API. Do not run unrelated historical migrations without a separate preflight.

Rollback: deploy the previous application commit. To restore the old constraint, first identify artists configured for 2 hours and obtain approval to choose a previously supported delay; then restore `IN (24,48,72,168)`. Do not silently change artist settings.

## Branded studio website links

Settings and Studio Configuration preview links use an authenticated redirect to the same configured public origin as invoices and consent (`MAIA_INVOICE_PUBLIC_URL`, falling back to `NEXT_PUBLIC_APP_URL`). Studio slug comes from the authenticated organization. The `/a/<studio-slug>` path remains necessary for tenant routing. Only known preview query parameters are preserved; provider callbacks and the app root are unchanged.

## Validation

585 unit tests passed; 44 optional database tests skipped in the default suite. Dedicated disposable PostgreSQL verification passed: migration, two-hour scheduling, deduplication, zero provider calls/outgoing messages in draft mode, draft claims after outgoing messages and for clients without chat history, stale draft rejection, pending draft preservation, mode/takeover handling, settings tenant isolation, invalid URL/timing rejection, and authenticated branded website redirection. Type checking and production build passed. Local mobile UI save at 390×844 verified with synthetic credentials and no provider secrets.
