# Test failure repair and estimate wording

## Original nine failures

Five test modules imported server-only application code without Next's server alias. `npm test` now preloads a Node-only runtime adapter matching Next's compiled server marker; it does not remove server/client boundaries from production. The adapter blocks external provider sockets. A subprocess test verifies both behaviors.

The route inventory exposed missing shared guards on appointment-client updates and signed-form reads. Both now use protectedRoute, retaining existing tenant/artist checks and adding the common session, record-scope, origin and cache handling. Additional tests deny unauthenticated, wrong-origin and foreign-record requests before database changes or provider calls. Legal-customer writes and provisioning review use the owner-only guard consistent with their existing server-side policy; read-only shared legal settings remain available.

Route coverage explicitly verifies the existing multipart logo guard, public logo capability and signed invoice capability instead of assuming every endpoint uses the JSON wrapper. Public invoice requests still enforce origin, bounded input, signed token and private cache headers. Square signature tests configure a synthetic webhook URL and verify rejection before database access.

Compliance tests now check the current server-provided registration profile and scoped SMS/invoice permission checks, including opt-out rejection, rather than obsolete local-variable names. Logo tests no longer connect to an ambient DATABASE_URL: schema/constraint checks run by default, while real table queries and migration journal counts are exercised in the disposable baseline rehearsal.

## Broader integration repairs

All optional application PostgreSQL files were exercised with fresh disposable fixtures, including Unix-socket proxies for the socket-only suites. Stale fixture expectations were corrected for shared studio configuration, owner-only financial operations, retired Square scheduling OAuth, bound Square payment settlement, immutable published consent versions and explicit passkey configuration. Historical migration rehearsals use their intended journal slice rather than replaying newer migrations against a current snapshot. Tenant FK tests isolate those constraints from later immutable-evidence triggers, preserving exact foreign-key rejection assertions.

The staging snapshot generator now preserves teammate deactivation triggers and records its current schema hash. Legacy release scripts are capped at their original migration range. The old Render initializer's schema approval pin remains unchanged: tests now verify that newer, unapproved schemas are refused before changing populated or empty databases.

## Database review and rollback

Migration 0028 duplicated the table, foreign keys and index already created by 0027, preventing a fresh journal replay. Its journal position is retained; it now checks that 0027's table exists instead of creating it again. Already-recorded entries are not replayed and no existing journal hashes are rewritten. This historical-file correction changes the file hash; existing installations must be reviewed before any future migration/adoption tooling is used. The pinned legacy Render initializer continues to reject the new journal.

Forward migration 0044 brings the journal path's appointment-location foreign key into parity with the existing Drizzle schema and snapshot, binding location and organization together. It adds the composite FK before removing the old single-column FK; invalid historical cross-tenant rows cause a failure, never deletion or automatic repair. Baseline tests compare unique keys semantically (including constraint-backed indexes) and prove fresh/upgrade/snapshot parity plus repeated-journal no-op behavior.

All SQL was tested only on disposable databases. No production migration, journal repair, customer record change or environment change was performed. Render's production build/start commands have no automatic migration or pre-deploy command. The application release does not depend on applying 0044. Any future production SQL requires separate explicit authorization and a read-only schema/journal review. Roll back the application by redeploying its preceding commit; no production SQL rollback is needed for this release. The migration file documents its non-destructive rollback order for any separately approved future rollout.

## Estimate reply

Prepared replies now say: “The estimate for [service] is [price], with an estimated duration of [minutes] minutes. If you would like to proceed, I’ll share available dates.” The instruction to repeat “I accept the estimate” is removed. Existing server-side sent-estimate and explicit natural client-acceptance checks remain unchanged. A formatting regression test covers this wording.

## Verification

- TypeScript and production build passed (Next's configured checks; no standalone lint script exists).
- Standard application suite: 556 passed, zero failed; its 39 opt-in database cases were exercised separately.
- Standard script suite: 37 passed, zero failed; eight opt-in cases are covered by separate fixture runs (one alternate bootstrap transport remains skipped in the container run).
- All 39 application database test files passed: 136 assertions/subtests passed, zero failed. One optional real Stripe sandbox checkout case was skipped because provider credentials/network were deliberately excluded; mocked payment tests and database payment lifecycle tests passed.
- All seven optional script database files passed: 11 tests passed, zero failed. The Unix bootstrap alternative is redundant with the tested container fixture path.
- No live SMS, email, Meta message, payment, registration or cron trigger was initiated. Production UI verification prepares/clears the composer only.
