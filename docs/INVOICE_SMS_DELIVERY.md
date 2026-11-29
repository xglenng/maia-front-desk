# Single-action invoice delivery

Invoice details has one primary **Send Invoice** action (or **Resend invoice** after submission). It attempts SMS to the client's recorded mobile number and emails the invoice when an email address is available. Missing email is skipped. There is no separate Text invoice section, consent checkbox, collection-method dropdown, or permission-refresh control.

The owner reported Twilio's confirmation that a client voluntarily providing a number for transaction-related communications can support invoice delivery without preliminary double opt-in. The authenticated Send Invoice action is recorded internally as `INVOICE_SMS_PERMISSION_RECORDED` with method/confirmation `SEND_ACTION`, invoice, studio, artist, exact client phone, staff user, timestamp, and versioned action text. This records the staff's send request; it does not claim the client checked a box or sent START. There is no automatic consent backfill for existing contacts.

The record authorizes only this invoice. It never modifies general `clients.sms_opt_in` or enables marketing, unrelated invoices, or recurring automations. Active approved sender credentials, invoice authorization, phone matching, opt-out history, and final transport checks still apply. STOP cannot be overridden by sending an invoice. If SMS fails or is blocked, email is still attempted independently when available. The UI shows each channel result separately and does not claim provider acceptance is confirmed delivery.

Permission is recorded only inside the protected invoice-send path after invoice/provider validation. An expected phone from the reviewed invoice is compared to the current client number; a changed number blocks SMS for review. SMS-only legacy actions retain their existing scope checks. Legacy explicit permission input is supported during rollout, but is no longer required by the primary action or exposed as controls.

No migration or new environment variables are required. No provider registration, phone purchase, payment, or live SMS is performed as part of development or deployment verification. Existing delivery ledger deduplication and uncertain-outcome handling remain enforced. This release does not include the separate, unfinished platform dashboard.

Verification includes TypeScript, production build, focused action/channel tests, and disposable PostgreSQL checks of the real transport with a mocked Twilio response. The checks cover a send with no permission controls, automatic invoice-only audit creation, no generic opt-in grant, missing email, changed phone, STOP rejection while email succeeds, cross-tenant/artist restrictions, and retry deduplication.

Rollback is an application revert. Invoice-only audit events remain retained; the previous deployed application still recognizes their scope. No client general consent has been changed by this flow.
