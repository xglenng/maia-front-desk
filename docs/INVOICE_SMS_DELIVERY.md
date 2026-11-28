# Texting invoices

Invoices is available in the desktop sidebar, Settings, and mobile More menu.

For an open invoice linked to a saved client, invoice details includes **Text invoice**. Email is optional for this action. Add a missing client phone number here; saving a phone number never grants SMS consent.

When consent is missing, the panel shows the artist's active, approved primary Twilio number and configured disclosure, provided the artist has a ready consent surface. The client can text START from the invoice's client phone to that number. The authenticated inbound webhook records consent for the exact organization, artist, client, and phone. Staff then select **Check SMS consent** and **Text invoice**. This also supports walk-in clients without email. An appointment agreement, another phone number's conversation, or a staff assertion of verbal permission does not unlock SMS.

The text-only resend action uses a request UUID and the existing invoice message ledger to deduplicate retries. Consent, opt-outs, sender readiness, invoice status, authorization, and organization isolation are rechecked server-side. Unknown delivery outcomes remain blocked for review. Submission to Twilio is not proof of delivery; delivery status comes from provider callbacks.

Combined Send Invoice / Resend invoice still attempts email and SMS independently and displays each result separately. Missing email does not prevent the SMS attempt.

No database migration or provider registration is required. Deploy the application to expose these controls. No live SMS was sent during development. Rollback consists of reverting the application change; existing consent and delivery evidence is retained.
