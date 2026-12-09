# Estimate acceptance and unavailable-day follow-up

A direct reply such as “That sounds good. Do you have any opening on Thursday?” now counts as acceptance of the successfully sent, current estimate. Recognition is restricted to an affirmative followed by a scheduling question; conditional/revised pricing, staff messages, unsent/failed estimates, stale revisions and ambiguous replies after an intervening question remain blocked.

Accepted QUOTE_APPROVED estimates can supply their service and duration for read-only availability. Booking still requires QUOTE_AI_SCHEDULING and existing booking validation. Organization, artist, client, conversation status, and actual acceptance checks remain enforced server-side. The prompt receives the real estimate status and must not restart pricing.

When the requested window has no matching slot, read-only lookup searches the following 14 local calendar days using the same service, duration, artist and time-of-day preference. It reports the requested window separately from up to three distinct-day alternatives. Provider and configuration errors do not trigger this fallback. Existing appointments/time off and native artist bookable hours remain authoritative. Location opening hours are not copied to artists.

No schema, configuration or production data changes. No customer messages or provider calls were made for validation. Draft-mode restrictions remain unchanged.

Validation: full standard application suite, TypeScript, production build. Regression coverage exercises the exact affirmative/Thursday example, conditional rejection, revision boundaries, availability-versus-booking authority, a closed Thursday with Friday/Wednesday 90-minute alternatives, tenant/artist forwarding, and fail-closed provider errors. Optional database integration tests are reported as skipped by the standard suite, not as passed. Production deployment is not part of this implementation-only request.
