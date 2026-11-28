# Requested invoice SMS: provider review and implementation decision

Researched November 28, 2026. Status: documented provider candidates; Maia-specific acceptance is not yet confirmed. No messages, registrations, number purchases, or provider changes performed.

## Product flow

The studio confirms the destination mobile number, explains that it will text the requested invoice, records the customer's affirmative request, and selects Send invoice. The customer need not send START first. This permission is invoice-specific; it must not subscribe the client to marketing or ongoing appointment automations. Appointment agreement alone is not an invoice-text request.

Keep STOP suppression, sender approval, exact phone and studio scope, authorization, retry deduplication, fixed message templates, and provider delivery status handling. A merchant-recorded request must not set the client's general smsOptIn flag. Reconsent after STOP follows the provider-approved process.

## Evidence and candidates

- Square documents merchant confirmation that the customer requested an invoice by text: https://squareup.com/help/us/en/article/8387-create-and-send-invoices
- Telnyx documents verbal opt-in for transactional toll-free use cases and a separate double-opt-in requirement if marketing is added: https://support.telnyx.com/en/articles/16290008-toll-free-submission-guide
- Telnyx also lists digital, paper, verbal, and inbound-message opt-in methods: https://support-v2.telnyx.com/en/articles/10729979-toll-free-verification-request-guide
- Bandwidth documents in-person and telephone verbal scripts in toll-free verification: https://www.bandwidth.com/support/en/articles/12823247-bandwidth-toll-free-verification-handbook
- Twilio's policy applies to all sender types and includes an express-written-consent clause for downstream software users: https://www.twilio.com/en-us/legal/messaging-policy
- Twilio also documents verbal-consent scripts in its verification errors: https://www.twilio.com/docs/api/errors/30838
- Short codes still require consent and program review: https://www.twilio.com/en-us/guidelines/us/short-code

Conclusion: Telnyx is a documented candidate for a requested transactional invoice flow using a dedicated verified toll-free number per business. This is not confirmation that Telnyx has accepted Maia or its studios. Ask about ISV/downstream requirements, evidence retention, registration amendments, invoice payment links, and STOP/reconsent before enabling it. Number type changes registration and delivery characteristics, not the basic need for permission.

## Ready-to-send review request

Subject: Maia ISV — customer-requested invoice SMS and verbal consent workflow

Hello,

Gavakata Software LLC operates Maia, a multi-tenant appointment and invoicing platform for independent tattoo, piercing, and beauty studios. We need to support a customer-requested, non-promotional invoice text, including when a customer walks in or calls and asks the studio to text their invoice.

Proposed workflow:
1. The studio confirms the customer's mobile number and identifies the studio as sender.
2. The studio reads an approved disclosure, including the invoice-only purpose, applicable message/data rates, voluntary choice, STOP/HELP instructions, and access to the studio's SMS terms/privacy notice.
3. The customer affirmatively requests the invoice by text. Maia records the studio, artist/staff user, destination number, invoice, timestamp, consent method, exact script/version, and supporting evidence required by your policy.
4. The studio selects Send invoice. Maia sends a fixed transactional template containing the studio name, invoice reference/amount, secure payment link, and STOP instructions.
5. This does not enroll the customer in marketing, recurring reminders, or receptionist automations. Existing opt-outs remain enforced.

Can you confirm in writing whether this is supported for independent studios using Maia as an ISV, without requiring the customer to first text START? Is a staff attestation with the above audit record sufficient, or is a recording, signature, or customer-authored written request required?

Please address local 10DLC and dedicated verified toll-free numbers separately, required registration/use-case amendments, acceptable invoice links, STOP suppression/reconsent scope, evidence retention, onboarding requirements, and all setup/monthly/per-message fees. If a dedicated short-code program changes the available workflow, please explain its requirements separately.

For Twilio specifically: please reconcile your downstream-user express-written-consent policy clause with the documented verbal-consent verification process and confirm which applies to this invoice-only ISV use case.

We are requesting review only; please do not provision numbers or submit paid registrations without our approval.

Thank you,
Garrett Glenn
Gavakata Software LLC / Maia

## Implementation after acceptance

1. Save the provider's written scope and approved script; amend affected sender registrations if required.
2. Add invoice-specific consent evidence using the existing database migration/review process. Bind it to organization, artist, client, exact normalized phone, invoice, capturing user, method, script/version, evidence reference, and time. Do not reuse the general subscription grant.
3. Add the unchecked merchant confirmation and approved disclosure to invoice sending. Require evidence appropriate to the accepted method. Recheck opt-outs and sender readiness at send time.
4. If switching, implement the selected provider behind the studio SMS interface, including tenant-specific credentials/senders, authenticated callbacks, inbound STOP/HELP handling, and conservative unknown-outcome handling. Do not reroute or release Embellished Studios' working local number automatically.
5. Test authorization, cross-tenant/artist access, changed phone, STOP/reconsent, retries, and uncertain outcomes in staging before an explicitly approved production deployment.
