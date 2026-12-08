# Client directory editing

The Clients dashboard now offers Edit for each accessible client. A modal edits first/last name, phone, email, and notes on the same record. GET/PATCH `/api/clients/[id]` use authenticated organization context; owners access their studio, other artists require an existing client association through artist_clients, appointments, non-test conversations, or invoices. Supervised artist restrictions continue to use the auth wrapper.

Only the four requested profile fields are accepted (name is represented by first/last). Unknown fields, including consent flags, are rejected. Phone/email may be cleared; numbers normalize using the existing client validator. Duplicate studio phone numbers and stale edits return 409. A shared system walk-in client cannot be edited here.

When the phone stays the same, consent flags/timestamp remain unchanged. A number change clears current SMS/marketing permission and sets SMS status to NOT_REQUESTED; new consent must be collected independently. Consent evidence and linked appointment/conversation/payment records are not deleted or reassigned. No provider calls or messages occur on edit. Existing provider/customer IDs and social identities remain untouched.

No database migration. Rollback by deploying the prior application commit; saved profile corrections remain. AI draft mode and Meta routing are unrelated and unchanged.

Validation: synthetic local PostgreSQL route integration verifies tenant and artist scope, unauthenticated/cross-origin rejection, consent-field rejection, contact normalization, duplicate/stale protection, unchanged-number consent preservation, new-number reset, and preserved conversation/message references. No external requests are allowed in that test. The production UI is verified by opening and cancelling the editor; do not change real client records solely for smoke testing.

## Mobile layout

At 700px and below the directory uses vertically stacked cards instead of a minimum-width table. Phone, email, created date, status, and Edit stack beneath the client name; long values wrap. Desktop retains the table and now includes email. This is a presentation-only follow-up; editing and consent behavior are unchanged.

## Dedicated edit page

Edit links now open `/clients/[id]/edit` instead of a dialog. The page reuses mobile-flow styling with app theme variables, a styled Save client button, and Return to clients navigation. The API and consent/history rules are unchanged. Live smoke verification opens the populated form and returns without saving client data.

## Compact reference layout and theme correction

Replaced the card/table directory with alphabetized contact rows: initials avatar, name, formatted phone/email, search, and a pink Add button. Entire rows open the edit page. Existing app navigation remains; no promotional campaign content or synthetic customer records were added.

Maia's current dark theme uses root inversion, not `--app-*` palette variables. The edit surface therefore uses a light base palette and inherits the existing inversion. Brand-colored controls opt out with the existing `data-keep-colors` convention.
