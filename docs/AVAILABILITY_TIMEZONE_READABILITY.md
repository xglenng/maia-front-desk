# Availability timezone and app readability

The authenticated `/api/availability` route resolves the authorized studio's timezone and passes it to the existing timezone-aware slot generator. Weekdays and working-hour boundaries use that timezone, including daylight saving changes. An unknown studio returns 404; an invalid configured timezone returns 503 instead of presenting unverified availability. Existing authentication, artist authorization, busy-event checks, and external-calendar failure handling remain in place. No migration is required.

Regression coverage checks Denver Monday–Friday 09:00–17:00 for winter and summer, weekend exclusion, the last 60-minute start at 16:00, and occupied slots. Route coverage exercises the real handler, invalid timezone, unauthenticated access, and foreign organization rejection.

Signed-in app controls use semibold labels and actions. Calendar hour labels, context, and appointment dialog controls have stronger text weights. Public studio website typography is unchanged. The selectors share the existing light/dark appearance mechanism and responsive layout.

Release requires explicit deployment approval. No changes to AI mode, messaging, appointments, or payments are part of this change. Roll back the release commit if needed; no data rollback is required.

## Predeployment verification — December 31, 2026

Visually checked the actual NativeCalendar, AppointmentSelection, and shared styles in an isolated local preview using synthetic Mon–Fri Denver hours and a 60-minute $50 Manicure with no deposit. Checked desktop 1440×1000 and mobile 390×844 in light and dark themes. Calendar controls/hour labels and service picker text remained readable; the mobile dialog had no horizontal overflow, and its lower fields, no-deposit summary, Cancel, and confirmation action were reachable by scrolling. Dialogs were cancelled without submission. The preview used stubbed read-only calendar data, not a live studio session.

Browser inspection of the actual slot generator output confirmed 40 hourly starts each for winter January 4–10 and summer July 5–11, 2027: Monday 09:00 first start, Friday 16:00 last start ending at 17:00, and no Saturday/Sunday starts. Theme and viewport do not affect backend slot generation. The authenticated route regression suite was rerun alongside the availability tests. Full authenticated live verification remains a postdeployment check; production was not changed.

## Reference toolbar refinement (not deployed)

The toolbar now uses semibold system typography, pill-shaped view/artist selectors, a consistent muted border, and a custom chevron. Toolbar sizing uses border-box so Availability no longer has a taller content-box minimum height. Verified actual computed select weight 600 and pill radius 999px; desktop 1440×1000 and mobile 390×844 preview checked in light and dark themes. Production build passed. This refinement is separate from live commit bd5d818 and awaits deployment approval.

The approved bd5d818 release is live. A signed-in read-only production availability request for January 4–10, 2027 returned 40 slots with first start January 4 at 16:00Z (09:00 Denver), final start January 8 at 23:00Z (16:00 Denver), final end January 9 at 00:00Z (Friday 17:00 Denver), and start dates Monday through Friday only. The signed-in calendar still displayed Active · Draft mode and computed 600 weight for its action controls. No messages, appointment confirmations, or charges were initiated.
