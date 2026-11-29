# Texting transaction invoices

The owner reported Twilio's confirmation on November 28, 2026 that transaction-related invoice texts may rely on the client voluntarily providing their mobile number for that transaction, without a preliminary double opt-in text. This implementation records that permission; it does not treat every stored number, imported contact, or appointment agreement as unrestricted permission to text.

## Artist workflow

Open a saved invoice or draft. Confirm the client's phone number, check the transaction-permission statement, select how the number was provided (in person, phone booking, intake, or client message), and select Text invoice or Send Invoice. No email or START exchange is required for this path. The client still must have provided the destination number for transaction-related texts, including this invoice, without withdrawing permission. The checkbox is unchecked by default.

Maia records the exact invoice, studio, artist, client/phone, authenticated staff user, collection method, timestamp, statement version, and statement text as an `INVOICE_SMS_PERMISSION_RECORDED` conversation audit event. The event is not an SMS message and does not inflate message usage. Missing email is skipped rather than reported as a delivery failure when the invoice is sent by text only.

General SMS subscription consent remains separate. Recording invoice permission never changes `clients.sms_opt_in` or inserts a general consent grant. It cannot authorize marketing, appointment automations, unrelated invoices, another artist/studio, a different phone number, or an invalid/closed invoice. STOP history and an opted-out client block this path; staff cannot override them. Existing verified opt-in/reconsent continues through the established flow.

## Delivery controls

The action API authorizes the invoice and artist before recording permission. Permission binds to the current phone and is rechecked by both invoice eligibility and the final Twilio transport. An active approved artist sender and valid provider credentials remain mandatory. The fixed invoice message identifies the studio and includes STOP instructions. Existing duplicate-send and uncertain-outcome protections remain in place.

The normal Send Invoice action issues the payment link and attempts available channels. Text invoice from a draft uses that same issue-and-send workflow. An open invoice can be texted or deliberately resent without email. SMS provider acceptance is not confirmation of delivery; callbacks report delivery status.

## Rollout, verification, rollback

No schema migration, new secret, phone purchase, or provider registration is needed: the implementation uses the existing tenant-scoped conversation audit ledger. No existing client is automatically marked permitted. No production record, registration, or live SMS was changed during development. Production deployment requires explicit approval under AGENTS.md.

Unit tests check affirmative attestation/method validation and channel independence. A disposable PostgreSQL integration verifies concurrent audit deduplication, exact phone/invoice/artist/studio scope, STOP handling, no generic consent grant, sender readiness, and the final transport through a mocked Twilio response. The test never sends a real text. TypeScript and the production build are checked.

Rollback is an application revert. Existing general consent is unaffected, and audit evidence remains retained. Older application code ignores the invoice-only event and will require the prior opt-in flow.

Provider context: https://www.twilio.com/en-us/legal/messaging-policy and https://www.twilio.com/docs/api/errors/30838. The owner's reported confirmation is not represented as an independent legal determination or a universal exception to provider/carrier requirements.
