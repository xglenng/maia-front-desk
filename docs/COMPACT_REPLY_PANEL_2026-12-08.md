# Compact inbox Reply panel

The Maia draft card, estimate/booking section and manual composer now share one Reply panel and one visible message editor. The estimate is a compact amount/duration/status row; Add/Edit estimate expands the existing service/price/duration form. Preparing an estimate still fills the editor without sending. Date drafting appears after the estimate has been sent and remains disabled until client acceptance and draft mode are confirmed. The server-side acceptance, revision, consent and send checks are unchanged.

Stored Maia drafts and artist-written replies keep separate text state while using the same editor. Switching between them preserves edits. Regeneration and immediate available-date preparation select the new Maia draft. Owner sends retain the stored draft ID for the existing claim/staleness checks. Supervised artists see Save for review instead of Send, and the existing review endpoint preserves the estimate revision. Clearing or switching conversations clears the estimate-send association.

Help, discard and activity history are collapsed by default. Frequent actions stay in a small wrapping toolbar; drafting is disabled when there is no unanswered client message. The shared light palette is retained so Maia's application-wide dark-mode inversion continues to work.

Validation:
- TypeScript, the full standard application suite (556 passed, zero failures) and production build passed. The 39 opt-in database cases are unchanged by this UI-only release and were comprehensively exercised in the preceding repair release.
- Local production-build UI used a fresh disposable PostgreSQL database, synthetic login/client/estimate/draft and blocked external provider sockets. Verified one editor and one Send button, preserved manual/draft edits, estimate preparation, expanded estimate editing, and no horizontal overflow at 390 × 844.
- In a synthetic accepted-estimate case, clicking Draft available dates immediately populated the same editor with real local-calendar slots. No cron run was triggered. Database checks showed zero appointment rows and zero automation jobs; message count remained at the three seeded fixture rows.
- Changed the synthetic account to a supervised artist and saved an edited date draft for owner review. No Send button was available, the estimate revision was preserved, and the message count stayed unchanged.
- Production verification prepares and clears an estimate only. No customer messages, live bookings, payments or production database changes are made.

No schema migration or environment change is required. Rollback is an application redeploy of the prior commit; message and estimate history are unchanged.
