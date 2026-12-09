# Consent links and mobile form

New manual and scheduled native consent SMS use the existing branded invoice public origin (MAIA_INVOICE_PUBLIC_URL, falling back to NEXT_PUBLIC_APP_URL) with /waiver/s/<opaque-token>. All 192 bits of the existing assignment token are preserved in a 32-character base64url encoding; existing long links and assignment hashes remain unchanged. No migration is required.

The public share page uses the existing native form API for validation and signing. Preview metadata contains only business name and a tenant-checked studio logo from the assigned form version. Invalid, void, completed, cancelled and expired requests do not expose branded preview data. No answers, signatures, client names or appointment details are included in preview metadata. SMS applications control preview display; an MMS attachment cannot serve as an HTML linked button. The URL remains in the text as a fallback.

Native consent controls have padded full-label tap areas, 24px checkboxes, 16px input text and 20px mobile page gutters. Consent wording and signature requirements are unchanged.

Validation: 577 app tests passed, 42 optional database tests skipped; targeted disposable PostgreSQL form integration passed with preview valid/invalid/void checks. TypeScript and production build passed. Browser check at 390px: no horizontal overflow, choice rows inset 20px, minimum row height 54px, dark theme preserved. Synthetic preview only; no messages or production writes.

Deployment pending approval. No database migration. Rollback reverts code; previously issued long and compact tokens represent the same capability (compact links need the route retained if rolling back after use).
