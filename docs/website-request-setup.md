# Request forms in website setup

Website setup now includes an optional request-forms step before the address/finish screen. Existing v1 progress at the address or completed screen resumes at this new step; earlier screens retain their progress. V2 completed progress is retained.

The step reuses the current form builder and editor. Forms created from website setup are saved inactive. Owners review the draft, explicitly enable **Publish public request link**, and save it before it appears on the public website. Skip remains available and does not create or publish anything. Existing active forms and their reusable links are not changed. Existing non-website builder callers keep their active-by-default behavior.

Barbering, Massage therapy, and General Appointment Request templates collect ordinary inquiries for staff review. They contain no medical questionnaire or consent signature and do not book appointments, request payment, or opt clients into messaging. General published forms can appear for any specialty. Other published forms remain scoped to the selected specialties. Request forms remain available independently of the consent-form subscription entitlement.

Migration **0048_website_request_types** widens only the request_forms/request_submissions category constraints. It does not backfill, activate, or otherwise update rows. Apply it before the new app release, using `scripts/render-website-request-types-migrate.cjs --check` then the explicitly approved `--apply` path. The runner pins the production target, validates journal and constraints, preserves historical entries, and uses a transaction with lock/statement timeouts. Production application requires user approval and `MAIA_APPROVED_WEBSITE_REQUEST_MIGRATION_0048=1`.

Rollback: leave the widened constraints in place if any new categories have been used. Never delete new forms/submissions or narrow the checks around existing data. Prefer a forward fix; older app versions may not list new categories. Existing form tokens, versions, active flags and submissions remain unchanged by the migration.

Validation covers migration repeatability and journal/data preservation, tenant isolation, unpublished form rejection, explicit publication, optimistic version conflicts, new-category submissions, disabled request preferences, and zero messages/appointments. Browser verification uses an isolated local studio; no production forms are created or published for testing.

Billing copy now explicitly lists invoice delivery by email/SMS and limits consent forms to Professional/Premium, with SMS or shareable consent links. Consent email delivery is not advertised because the existing consent sender is SMS-only. SMS setup, permission and segment allowance requirements remain visible. No pricing, subscription entitlements, payment integrations or messaging modes are changed.
