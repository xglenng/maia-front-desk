# Consent starters and private photo IDs

## Manual service templates

Massage therapy and esthetics each have an adult and a parent or guardian template. Studios should review the service description, risks, care instructions and eligibility rules before use. The client intake section collects preferences separately.

Choose **Use a template**, edit the wording, then select one matching service under **Manual assignment**. Without a selection the form saves as inactive. Staff can link it later in form settings. The service type must match the template’s specialty, either `MASSAGE` or `ESTHETICS`.

In **Sent forms & upcoming appointments**, choose the form explicitly for the matching provider and service. Known client ages must match the audience. If the birth date is missing, verify the audience before choosing. These forms do not participate in automatic selection, scheduled sends or reminders. Manual SMS still requires client opt-in.

The form stores its specialty in `metadata.manualIndustry` and uses the existing service ID. No migration is needed. Before reverting to a release without manual routing support, deactivate these forms and retain their issued links and signed records.

## Body art templates

Artists can load an editable adult tattoo or piercing starter using **Use a template** beside **Build your form** on `/waivers/new`. The brand defaults to the authenticated organization's public name (falling back to its internal name) and can be changed in the picker. Closing the picker leaves the draft unchanged; replacing a draft requires confirmation. The selected artist's display name and brand are materialized in the draft, not looked up dynamically when a client signs. Changing the artist requires reloading the starter before saving, so old branding is not silently carried to another artist. Existing saved forms are never replaced automatically.

The wording is an original editable starter informed by the artist's supplied Jotform structure, the Association of Professional Piercers' consent/documentation guidance, and public health examples. It is not a certified jurisdiction-specific form. Refund rules, blanket liability releases, medical questionnaires, minors/guardian signatures, and staff inventory records are not copied into the starters. Optional photography and apprentice-observation questions permit a decline. The full-name, drawing-signature, and agreement controls remain in the existing signing workflow.

References:
- https://safepiercing.org/wp-content/uploads/2020/10/APP_Procedures_2013_A_Web.pdf
- https://swuhealth.gov/body-art/

## Photo ID workflow

A single **Photo ID** element can be added to a native form. It can be optional or required using the existing Required setting. It is optional in the starters: verifying identity and retaining an image are different requirements and vary by jurisdiction. The studio must review local requirements and still perform its identity/age check; Maia does not authenticate the document, recognize faces, or infer a client's identity from an upload.

Clients select/take one JPEG or PNG image, up to 5 MB. It is sent with the signed form, not uploaded to a public URL. The endpoint streams with a strict body limit, validates the file signature and decodes the image with a 25-megapixel limit, strips original metadata by re-encoding, resizes to at most 2000×2000, and stores at most 2 MB of normalized JPEG data. Other image formats, animated/multipage files, URLs, and arbitrary file attachments are rejected. No original filename or image contents are logged.

The existing AES-256-GCM compliance-secret encryption mechanism encrypts image data before storage in `waiver_identity_documents`. The table has tenant-qualified foreign keys to the assignment and submission and permits one image per assignment. A hash/type/size reference is included in the immutable signed evidence; the encrypted image is stored separately. The signature, attachment, assignment completion and event commit in one transaction. Retries do not create duplicate signed forms or documents.

Authenticated studio owners and the appointment's assigned artist can download the image via `/api/waiver-assignments/[id]/photo-id`. Other artists, tenants, and anonymous users receive no image. Downloads are audited and use attachment/no-store/no-sniff/no-referrer headers. Public form GETs do not return document data or storage URLs. There is no public object storage, OCR, or external identity processor.

## Release and rollback

- Apply reviewed `0022_private_consent_photo_ids.sql` before deploying: it adds a private table and a tenant-qualified identity index without changing existing form/submission contents.
- Private storage requires the existing `COMPLIANCE_ENCRYPTION_KEY` (or existing Twilio encryption-key fallback). Keep that key stable and included in the deployment's backup/recovery process. Do not rotate it as part of this release. Forms with Photo ID cannot be created when encryption is unavailable.
- This first version retains images with studio records. It adds no automatic deletion/retention schedule. The studio must establish its applicable retention policy; future image purging can preserve the hash in signed evidence.
- Rollback: keep the additive table/index and encrypted records. Disable any new forms containing Photo ID before rolling application code back to a version that cannot render that element. Do not drop identity records or rewrite signed evidence during rollback.
- Production migration and deployment require explicit approval. No production records, Jotform content, or messaging configuration are changed by implementing this feature locally.

## Studio logos for consent forms

Studio Settings → Studio branding stores a normalized logo for the signed-in studio. Artists may add its active version to a new form, or upload or explicitly replace it from the builder; the builder and draft PDF use that version. Replacement changes the saved studio logo for future forms. A signed form retains its original logo asset even when the studio replaces or removes its current logo. Do not delete historical logo assets while signed records reference them.

## Removing forms

The form's Active setting is its automatic routing rule. Turn it off before using **Delete form**; Maia removes the form from current lists and future selection without deleting the form, assignments, or signed evidence. Previously created native assignment links continue to work under their existing expiration and appointment-status rules. Inactive forms remain inactive when an external provider is synchronized.

## Signed consent retention

Signed Maia submissions are retained for at least three years from signing. There is no automatic deletion after that period: database triggers reject updates, deletion, and truncation of signed submissions and stored identity documents indefinitely. They also preserve logo assets and prevent changes to the name, version, or text of a referenced template; deactivating a template remains allowed. Foreign keys preserve the appointment, artist, and template records needed by the authorized Signed forms archive. Database administrators can override or remove triggers, so operational privileges, backups, and restore procedures must also preserve these records.

The archive retains the signed definition, answers, drawn signature, and signing time for current Maia forms. Older records retain whatever was originally captured: where no snapshot exists, the archive labels retained template text as potentially different from the signed version. External provider submissions remain with that provider and are not represented as retained copies by Maia. Uploads of photo IDs and historical logo assets are retained as part of the evidence; keep the encryption key and historical assets available for as long as their records are retained.

Deploy `0026_signed_consent_retention.sql` using the reviewed Drizzle migration process after backup and review of all pending migrations. Production migration requires explicit approval. Rollback must preserve the evidence and restore equivalent safeguards before removing these triggers; disabling or dropping them removes the database retention protection. The migration cannot restore evidence already deleted or reconstruct an absent historic snapshot.

Logo support requires `0025_studio_logo_assets.sql`. If the table is missing, form creation remains available without a logo and the builder reports that the database update is needed. The Studio logo setting also reports that update as unavailable.

Before deploying logo support, an operator should verify the intended database and migration history. Read-only checks are `SELECT to_regclass('public.studio_logo_assets');` and `SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at DESC;`. Compare the 0025 row's hash to `shasum -a 256 packages/db/drizzle/0025_studio_logo_assets.sql`; an existing table alone does not establish that the migration journal is correct.

With an authorized, correctly targeted `DATABASE_URL`, run `npm run db:migrate` from the repository root; this applies **all pending** Drizzle migrations, including 0025, not just 0025. Review the pending migrations and take the normal backup first. Repeat both checks afterward. Do not run this against production without explicit approval. If rolling back application code, retain the additive table and logo assets for existing forms and signed evidence.

Behind a proxy, configure `NEXT_PUBLIC_APP_URL` (or `MAIA_ADDITIONAL_APP_ORIGINS` for additional trusted origins) to match the browser-facing app origin. Logo uploads use Maia's shared same-origin policy and reject other origins.

Verification: unit tests cover starter branding and dedicated upload validation. The isolated PostgreSQL test covers required uploads, invalid/oversize files, image normalization/encryption/integrity, concurrent signing/replay, denied cross-artist/cross-tenant downloads, access audit, foreign-key isolation, and atomic rollback on document failure. Only synthetic images and clients are used.

## Service request forms

The template picker offers editable request forms for the studio's selected specialties when Audience is **All**. The piercing and tattoo introductions, including the example response time and deposit wording, must be reviewed and edited by the studio before sharing. A configured studio logo is included by default. Request forms are separate from consent forms: they have reusable public links, do not collect signatures or record signed-waiver status, and are never selected for appointment waiver routing. Submitting one does not create an appointment, collect a deposit, or grant SMS consent. Staff can edit a request form or deactivate its link from **Request forms** on the Waivers & Forms page.

The tattoo template offers three private JPEG or PNG inspiration images, each limited to 5 MB on upload and normalized to at most 2 MB. Images use the existing private photo-ID image normalization and AES-256-GCM encryption mechanism, but are stored separately from signed consent evidence. Requests retain the submitted form definition, answers, assigned artist, and submission time. Owners and the assigned artist can view the submission and its images; unread notification state is per recipient. Notifications are refreshed when the bell opens, through the page refresh action, and periodically. Requests and their notifications are committed together; a submission key retained in browser session storage makes retries idempotent. Changing a form invalidates an unsent page version, while a retry of an already accepted submission remains safe. Public intake uses the existing durable rate limiter.

Submitted inquiries are also available from **Waivers & forms → View submitted requests** at `/requests`. The list includes existing submissions, supports request-type filters and pagination, and opens each saved request with its images. Owners can view studio requests; artists can view their assigned requests. Listing requests is independent of notification read status.

### Request form release and rollback

- The additive migration is `packages/db/drizzle/0034_request_forms.sql`; the corresponding journal entry is in `packages/db/drizzle/meta/_journal.json`. It adds request forms, submissions, encrypted attachments, and per-person notification records with tenant-qualified references.
- Apply the reviewed migration before deploying the application. `npm run db:migrate` applies **all pending** migrations, not just 0034. Verify the target and complete migration history, review every pending migration, take a backup, and obtain explicit production approval.
- A fresh replay of the current journal fails before 0034: both `0027_owner_welcome_emails.sql` and `0028_awesome_frank_castle.sql` create `owner_welcome_emails`. Do not edit historical migrations or assume this affects an existing database in a particular way; inspect its actual journal and resolve any pending-history conflict before migration.
- `COMPLIANCE_ENCRYPTION_KEY` (or the existing Twilio fallback) must be a stable base64-encoded 32-byte key. It encrypts both reusable request-link tokens and images. Back it up securely; losing or changing it without a reviewed re-encryption procedure makes those records inaccessible.
- There is no automatic request/image retention or deletion policy. Establish applicable retention and access procedures before use. Link tokens grant public submission access and should be handled as shareable capabilities.
- For rollback, deactivate request links first and arrange authorized access to existing requests and unread notifications. Rolling application code back removes their UI; retain all four additive tables, records, and encryption keys. Do not drop request data or modify signed consent evidence. Restoring the feature requires compatible application code and the retained database state.

## Business specialties and form capabilities

The guided setup and Studio settings let the owner select multiple specialties, review a suggested staff term, and independently enable consent and request forms. An organization with no confirmed specialty keeps the previous tattoo/piercing starter suggestions and existing enabled form behavior; no business name is used to classify it. Changing specialties changes suggestions only, not saved services, prices, policies, forms, or integrations. Hair, nails, and esthetics have editable inquiry starters; no unreviewed consent wording is supplied for those industries.

On Studio settings, **Save configuration** saves changed specialties and form capabilities together with the other studio configuration. Locations, hours, and logos retain their separate save workflows. The onboarding wizard has its own **Save business settings** action.

Turning off a capability prevents new forms and hides its starter suggestions. Existing forms and their public links remain usable until staff explicitly deactivate each link; submissions, attachments, signed records, and notifications remain accessible. Consent settings also stop automatic consent links and reminders, including pending jobs when processed. A send already handed to a provider may still complete. Previously cancelled jobs are not automatically recreated on re-enabling; review the automation settings and upcoming appointments. Manual access to existing consent forms remains available. Request and consent settings do not change SMS marketing consent.

Release requires reviewed `0035_industry_settings.sql` and the matching Drizzle journal entry. The migration adds organization preferences with backward-compatible defaults and expands request types. Before release, inspect the target migration journal, constraint names and all pending migrations, take a backup, and obtain production approval. A fresh journal replay currently fails at the duplicate owner welcome email migrations 0027/0028; do not rewrite historical migrations without a separately reviewed resolution. The new migration was tested from a synthetic 0033 upgrade baseline.

For rollback, preserve the preference columns and new request data. Older application code cannot render or create the new request types correctly; deactivate their public links explicitly and arrange staff access to their submissions before rolling back. Do not narrow the request-type constraints while such records exist, and do not delete stored forms or submissions.

### Public studio website

The existing `/a/[slug]` studio URL is a single page with active request forms matching the business specialties selected during onboarding, public contact/location details, and active FAQs. Visitors can expand a form and submit it on the page through the same request API as the reusable standalone link; uploads, retry protection, and per-person notifications are shared. Multiple artists' forms are labeled by artist. Existing active links remain public when the request capability preference is turned off; deactivate an individual form to remove it from the website and stop accepting submissions.

Website phone and email come exclusively from Studio Configuration → Business profile → Public phone / Public email. Blank values hide that contact method; location phone/email, artist login details, and compliance contacts are never used as fallbacks. Addresses still come from active locations. FAQs come from Studio Configuration. Inactive locations and their FAQs are omitted. No FAQ answers, services, booking policies, response times, or deposit requirements are generated. The FAQ section is omitted until active questions exist. Private compliance contact information is not used as a public contact fallback. Existing privacy, terms, and SMS preference links remain in the footer. No migration is required; rollback restores the previous page and retains all submissions.

Website headlines and specialty labels follow the saved industry selection. Multi-specialty businesses combine matching request forms. Businesses without an industry selection retain the legacy tattoo/piercing defaults; Other uses generic copy. Forms for unselected industries are hidden from the website without deactivating their standalone links or deleting submissions. Contact details and FAQ answers remain the studio’s saved content.
