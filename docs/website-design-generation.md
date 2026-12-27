# Studio website design generation

Owners can generate an original industry-informed website design using Maia's existing server-side OpenAI integration and model configuration. Generation selects validated layout, typography, alignment and corner settings; it does not generate executable HTML, copy other websites, or invent services, prices, policies or availability.

Owners choose one to three six-digit colors for primary, background and accent roles. Missing roles receive neutral defaults or reuse the primary color. Foreground colors use calculated contrast. Manual design controls remain available without AI access. AI generation requires an eligible AI plan and is limited to three attempts per studio per rolling 24 hours, including failed attempts.

## Review and publishing

Generate and Save & preview write only the studio's private draft. The existing published design remains unchanged. The preview uses actual saved studio content, is owner-only, and is read-only: request forms and links cannot be used inside it. Publishing requires loading the current saved preview and explicitly choosing Publish website design. Subsequent edits require another review. Version checks reject stale concurrent changes.

All persistence derives organization identity from the authenticated owner. Client-supplied organization fields are rejected. Existing messaging, AI reply mode, appointments and payments are unaffected.

## Rollout

Migration `0049_studio_website_designs` adds a separate design table without updating existing studio rows. Apply it before deploying the app, after explicit production approval. The release-specific `scripts/render-website-design-migrate.cjs` validates the target and migration history, supports a read-only `--check`, and requires `MAIA_APPROVED_WEBSITE_DESIGN_MIGRATION_0049=1` for `--apply`. Applying twice is idempotent. Do not run the generic migration runner against production without reviewing pending migrations.

Public websites retain their existing appearance until a design is explicitly published. Public rendering also falls back to the current appearance if the new table is absent; editor operations fail closed. For rollback, revert the application release and retain the additive table and its data. No destructive rollback is needed.

## Validation

Typecheck, production build, and 627 runnable unit tests passed (56 optional database tests skipped). A focused disposable PostgreSQL integration test passed, covering migration idempotency and preserved history, authentication, tenant isolation, bounded input, optimistic conflicts, draft/published separation, AI eligibility and limits, and provider failures.

Browser checks used a synthetic local studio: one-to-three color controls, generated preview, explicit publication, subsequent draft isolation, mobile light/dark layout, and anonymous private-preview rejection. No customer messages, bookings, or charges were created; the synthetic provider was mocked and draft reply mode remained enabled.

OpenAI transport was mocked throughout validation. Live model access and output have not been verified for this feature. A production generation smoke test should be separately authorized because it consumes API credits.
