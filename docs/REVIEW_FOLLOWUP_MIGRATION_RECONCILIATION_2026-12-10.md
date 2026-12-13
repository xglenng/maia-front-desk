# Review follow-up migration reconciliation

## Confirmed production findings (read-only, December 10)

Production has 44 journal rows, through `0043_teammate_deactivation`. Every row matches its current SQL file except `0028_awesome_frank_castle`.

The stored 0028 hash is `3f413faa7906210042f6eef0261cc52dd4be5ccfeab6c43d68aec2ff9014f35a`. It exactly matches the original SQL at Git commit `dd5127249b052279a011d593c90fba729e24f1e9`. The December 8 test repair (`7c2abe7`) changed the file to a prerequisite check because 0027 and the generated 0028 both created `owner_welcome_emails`. This explains the hash difference. The production row correctly preserves the bytes originally recorded; it does not need to be overwritten.

Production's actual owner-welcome table columns, defaults, foreign keys, checks, primary key and due index match the historical DDL. The approved historical SQL is archived byte-for-byte in `packages/db/migration-history/0028_original.sql`, with provenance and its pinned hash in `manifest.json`. It is evidence only and is never executed by the release runner.

Migration 0044 is pending: production still has the single-column appointment location FK. The read-only tenant audit found zero appointments with missing or foreign-organization locations. The review timing constraint currently permits 24, 48, 72 and 168 hours. Review follow-ups remain disabled for all existing artists, and draft settings were not changed.

## Proposed reviewed rollout

1. Confirm a current restorable production backup and record its identifier before the approved mutation window. No customer data backup is exported by this review task.
2. Run `scripts/render-review-followup-migrate.cjs --check` against the pinned production target. This uses a read-only transaction with a 30-second timeout. It already passed against production and reports exactly 0044 and 0045 as pending.
3. With separate explicit approval for both migrations, use `--apply` and `MAIA_APPROVED_REVIEW_MIGRATION_0044_0045=1`. The runner pins the production service/database, verifies contiguous migration history, accepts only the current file hash or the single proven historical 0028 hash, and validates the actual affected schema. Unknown hashes, missing entries, duplicates, schema drift and invalid tenant locations stop the release.
4. In one transaction, acquire a release advisory lock and table locks, with a five-second lock timeout and 30-second statement timeout. Apply **0044 first**, adding the tenant-composite location FK before dropping the old single-column FK. Apply **0045 next**, allowing the two-hour timing. Append both exact hashes to the journal in order. Preserve all older journal rows, artist settings and customer records. A failure rolls back both DDL and journal inserts. No customer, payment, messaging or automation endpoints are called.
5. Deploy the application with the two-hour option, verify it live read-only, and verify draft mode remains enabled. Existing artist timings/defaults remain unchanged. Configuring Val's actual review link, enabling follow-ups, or changing her timing requires a separate explicit settings instruction.

The earlier rejected proposal would have applied 0045 without recording it because 0044 was pending. This plan replaces that proposal with an ordered, fully journaled rollout supported by historical-source and schema evidence. No bypass or production mutation was attempted during this review.

## Rollback and failure handling

Before commit, PostgreSQL rolls back both migrations automatically on any failure. A busy table causes a bounded failure rather than waiting indefinitely. Re-running a successful rollout verifies the recorded state and returns a no-op.

After commit, the preferred application rollback is to redeploy `1f8680c`, retaining the expanded check and stronger tenant FK. Existing values are compatible because no artist is switched to two hours automatically. Do not delete or edit journal rows. Restoring the older review constraint requires first auditing any artists that later selected two hours and separately approving their timing changes. Keep the stronger tenant FK unless a separate rollback is reviewed. A backup restore is reserved for an independently reviewed recovery incident.

## Verification

- Production read-only audit and release `--check` passed. No schema, journal, network policy, artist settings or customer records changed.
- Disposable PostgreSQL release rehearsal passed (3 tests, including the lock-timeout subtest): exact legacy hash recognition, strict history validation, unknown-hash rejection, cross-tenant rejection, injected failure after 0044 with complete rollback, bounded lock-timeout rollback, ordered 0044/0045 journal inserts, old-history preservation, artist data preservation, repeat no-op behavior, valid two-hour save and rejection of unsupported timing.
- Dedicated two-hour review follow-up PostgreSQL test passed: scheduling, idempotence, unsent drafts, stale-draft rejection, tenant-scoped settings, takeover handling and zero provider requests.
- Fresh journal replay, populated upgrade, schema parity and repeated no-op migration tests passed (2 tests). The archived historical source is outside the Drizzle journal and is not replayed.
- Default unit suite: 587 passed, 45 optional database tests skipped; dedicated tests above were run separately. Type checking passed. Production build passed.

No production deployment or migration has been performed for this proposal. Draft mode remains on, and no customer messages were sent.

## December 12 approved release preparation

User approved backup verification, ordered 0044/0045 application and deployment, preserving draft mode and sending no customer messages. The release is based on production commit `1edf30e` to preserve its newer booking fix. Render reports point-in-time recovery AVAILABLE, with the recovery window beginning December 8 at 10:33:03 UTC. This verifies managed recovery availability, not a test restore. Direct database access is currently unavailable, and the local SSH key is not registered with Render. A Render-native one-off migration process can use the service’s internal database connection without opening external access; it runs only the reviewed migration code, never the automation queue. No IP lookup service or security-policy changes are used.

## December 12 migration execution

Render-native read-only preflight `job-dceu5j7f3r2c73f2fiqg` succeeded. The approved ordered transaction then succeeded as `job-dceu637f3r2c73f2hnmg`, finishing December 13 at 00:13:35 UTC (December 12 in America/Denver). Its verified result: migrations recorded through 0045, all older journal records preserved, artist settings preserved, and not previously applied. Both processes used identical reviewed-source bundle SHA-256 `98ec60b02c998e7c5a34fb1e232f4a46f78c73c01ca06e9ce56fbc172a843032`. Recovery availability was rechecked before each process. No external database allow-list, SSH registration, provider settings, automation queue, customer messages, or artist timings were changed. Application deployment follows this verified migration result.
