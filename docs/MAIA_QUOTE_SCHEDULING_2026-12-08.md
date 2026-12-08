# Maia scheduling for approved estimates

Approved estimate availability follows the artist's scheduling configuration, independently of the selected payment processor. With Maia scheduling, use the artist's active Maia service list and approved duration. Square service mappings are required only for artists explicitly connected to Square scheduling.

Native approved-quote bookings validate the active tenant/artist service, lock the artist calendar, check native hours, time off and conflicting appointments, then record an INTERNAL appointment using approved price/duration. The quote event uses the internal appointment ID for confirmation; no external booking/customer is created. Payment processor selection remains independent, including Square invoices/deposits. Existing quote-state locking prevents a second booking for the same request.

Inbox hides Square booking linking under Maia scheduling and links to Maia service management. Draft mode and sending permissions are unchanged. No production configuration, customer messages, payments or bookings were modified during verification.

Validation: 27 focused quote, scheduling provider, and native calendar policy tests; TypeScript and production build. Actual live booking/payment delivery was not exercised. No database migration required; rollback by reverting this release.

Full repository suite: 527 passed, 37 skipped, 9 failed. The failures match the previously recorded baseline (existing source-contract checks and unavailable PostgreSQL/integration prerequisites); focused scheduling tests all pass. No lint script is defined; Next production build performs its configured checks.

Follow-up: removed Square scheduling connection, reconnection, catalog mapping, and booking-permission controls from Scheduling and onboarding. Scheduling now links to Maia calendar/availability and Maia service management. A recovery action remains for legacy external scheduling connections to switch back to Maia without deleting history. New Square scheduling OAuth requests return 410; existing separate payment authorization stays available. Square catalog import into Maia services is unaffected and does not enable external scheduling.
