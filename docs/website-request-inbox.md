# Website requests in the inbox

New public request submissions create a request record, a separate client and WEBSITE conversation, the inbound form answers, a source-request event, a draft job, and existing internal notifications in one database transaction. The existing form/version validation, upload protections, rate limits and idempotency keys still apply. If the inbox write fails, the whole submission rolls back so the same request can be retried safely.

Each public request gets its own client/thread. Unverified form phone numbers are not used to merge into an existing client's private history. No SMS opt-in or marketing consent is granted. Images remain in private request storage and are available through the authenticated source link; the AI receives textual answers, not image storage tokens.

## Draft processing

The existing five-minute automation scheduler processes `WEBSITE_REQUEST_DRAFT` jobs. They use normal queue claims, leases, retry/failure tracking, tenant checks, and the existing Maia agent with read-only draft tools. Drafts are saved as pending `AI_DRAFT_CREATED` events, never sent assistant messages. These jobs have no provider-delivery phase and leave `sent_at` and `result_message_id` empty.

The worker checks AI plan access, receptionist availability, conversation state, source identity and inbound version. Human takeover, closure or a newer inbound suppresses stale automatic drafting, including a takeover during generation. Existing manual or automatic drafts are not overwritten by a retried job. Provider failures preserve the request and conversation; staff can use Draft reply to retry. A draft is not promised immediately: background scheduling can take about five minutes, while the inbox thread appears as soon as the request is saved.

Website conversations have an explicit DRAFT override, cannot select automatic reply mode, and force read-only agent tools even if a default mode changes. Both AI message persistence and the manual send endpoint reject WEBSITE delivery. The inbox displays the unsent draft, original request link, queue state and delivery limitation. No phone consent or outbound channel is inferred from submitting a form.

## Existing requests

New requests connect automatically. Previously saved requests are not bulk modified. On a request detail page, Open in inbox & prepare draft imports that one request using the same transaction and submission lock. Repeated/concurrent imports return the existing thread. After linking, Open in inbox navigates to that exact conversation on desktop and mobile. Owner/assigned-artist access and normal studio-access checks apply; supervised artists retain the existing protected-route restrictions.

## Release and rollback

No database migration, new key, environment change or customer-message permission is required. Deploy the app only after explicit approval. Existing artist reply modes, SMS/social conversations, submitted forms and notifications are preserved. The release does not backfill production requests automatically.

Rolling back the app retains request and inbox records. Old workers do not recognize the new draft-job type and can cancel pending jobs; re-enable this release and use Draft reply to retry if necessary. No destructive rollback or deletion of customer data is required.

## Validation

- Typecheck and production build.
- Full runnable unit suite: 627 passed; database-optional tests are separate.
- Dedicated local PostgreSQL integration: concurrent/replayed submissions, rollback on inbox failure, no client-history merge or consent grant, tenant/artist isolation, source links, existing-request imports, forced draft mode, blocked sends, queued model generation, provider failure, retry deduplication, takeover before/during generation, and AI-disabled plans.
- Existing website request setup and general request-flow regressions, including forms, uploads, idempotency and internal notifications. The consent-disabled fixture was updated to use a consent-applicable service so it tests that gate rather than the earlier service-type gate.
- Local browser flow: public form submission -> inbox thread -> background worker -> unsent draft; source-request link, disabled Send, and mobile deep-link navigation without horizontal overflow.

All model transport in these checks was mocked and external provider networking was blocked. No production submission, customer message, booking, invoice or charge was created for this implementation. Live AI generation for this new intake path remains to be smoke-tested after approved deployment.
