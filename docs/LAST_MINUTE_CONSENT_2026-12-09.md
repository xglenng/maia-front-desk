# Last-minute consent scheduling

Consent uses a separate scheduling policy from appointment reminders. For an eligible confirmed tattoo or piercing appointment whose required deposit is paid:

- At least the configured lead time remains: consent is due at appointment start minus that lead time.
- More than five minutes but less than the lead time remains: consent is due five minutes after verification.
- More than zero and at most five minutes remains: consent is due immediately, rather than omitted.
- At or after appointment start: automatic consent remains skipped.

The same policy applies to lifecycle scheduling and artist timing resync. Tenant, service/form scope, consent opt-in, payment, human takeover, signed-form and deduplication guards remain enforced. No migrations or environment changes.

Due immediately means eligible for the next scheduled automation run; it does not synchronously send SMS or guarantee delivery before the appointment starts. The worker retains its already-started cancellation guard. Staff can prepare/share a form through the existing manual workflow if needed. AI draft mode is separate from consent automation scheduling.

Validation: application suite 580 passing, 42 optional database tests skipped; separately executed disposable PostgreSQL Square webhook and waiver scheduling tests pass, covering 119/90/30/10/4/1 minutes remaining, start/past-start cutoffs, duplicate notifications, non-tattoo adult-form exclusion, tenant/settlement failures and timing resync. Test data is synthetic and Square responses mocked; no customer messages or real charges. Typecheck and production build/lint required before release.

Rollback: revert this change and redeploy. No schema rollback. Existing already-queued due jobs remain subject to worker safeguards.
