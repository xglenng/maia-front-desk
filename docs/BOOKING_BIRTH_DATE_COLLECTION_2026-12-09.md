# Collect birth date before age-specific consent booking

Unknown age does not select an adult-only form. Once the current estimate is sent and accepted, an unbooked conversation with an applicable age-specific consent form and no universal form drafts: “Before we book, what is your date of birth (YYYY-MM-DD)? This helps us prepare the correct consent form.” Explicit read-only availability requests remain available without collecting birth date.

A deterministic evidence-validated action saves only a complete, valid ISO birth date from the latest CLIENT reply to an actually submitted assistant/artist date-of-birth question. Unsent drafts and generated messages do not count as sent questions. Ambiguous dates, ages, impossible dates, future dates and extra instructions are rejected without guessing. Existing birth dates are never overwritten. The reply does not change SMS consent. Audit events record only the source message ID, not the birth date.

The artist-reviewed booking action and AI booking tools block applicable new bookings until the birth date is saved. Universal forms, disabled consent configuration and non-body-art services do not gain a new birth-date requirement. Existing linked bookings are preserved. The recorded date routes the form; it does not establish legal eligibility or remove artist review.

Draft mode remains enforced: the question and acknowledgment stay in drafts. No customer messages, payments or production changes are needed to test this. No migration or environment changes.

Validation: application unit suite, typecheck, production build/lint, disposable PostgreSQL birth-date collection regression, existing booking approval and Square paid-consent regressions. The new integration test covers an unsent question, invalid/ambiguous replies, positive capture, booking blocked before capture and approved after, no overwrite, cross-tenant rejection, unchanged SMS consent, and no provider calls/messages/automation jobs.

Deployment requires production approval under AGENTS.md. Rollback by reverting the code and redeploying; retain collected client details and conversation history.
