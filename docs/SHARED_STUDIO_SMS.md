# Shared studio SMS

An owner can set up services, operating hours, and availability before reviewing shared texting. The owner confirms the legal business and opt-in evidence once. The setup records one request per organization. When live first-account creation is enabled, the cron worker creates the first Twilio subaccount if needed, then requests the number and submits verification. It reuses an existing active reviewed account. An unbound account or an uncertain prior creation attempt requires reconciliation. Verification polls run through the same worker. Uncertain attempts move to Action required so support can reconcile provider state before a retry.

The owner review form prefills saved business and contact details and links to the published policies and hosted SMS opt-in form. A saved EIN is reused server-side when the owner leaves its field blank. The owner supplies any missing information and public screenshot URLs showing the unchecked opt-in before confirming.

New artists without dedicated numbers can use the approved shared sender. Consent checks still apply to the artist and client. Incoming SMS with one matching active artist goes to that artist. Unknown or ambiguous replies enter the front desk artist’s inbox for owner assignment. AI stays off in that conversation until a user enables it after assignment.

## Release and rollback

Apply additive migration 0050 before releasing code that reads the new table. Run the database and mocked-provider checks on a disposable database. Complete a live check for the confirmed studio and verify sender approval, an unambiguous reply, and owner assignment before releasing to production.

Rolling back the application leaves the setup table and any carrier resources in place. Reconcile queued or processing rows before restarting a newer worker. Keep the Twilio number and verification record available during rollback to avoid interrupting existing conversations. Any release of a phone number or removal of setup records requires a separate review.
