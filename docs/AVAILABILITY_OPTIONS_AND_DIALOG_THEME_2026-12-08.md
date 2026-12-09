# Availability options and calendar dialog theme

Availability selection now prefers distinct local days and fills remaining choices with other actual openings when fewer days are available. Native availability applies its 20-slot cap after selecting across days, so a busy list of starts on the earliest day cannot hide every later day. Estimate date drafts and unavailable-day alternatives share the same selection helper. Duplicate starts are removed. Only one genuine opening still produces one choice; no availability is fabricated.

The native calendar modal receives the dark theme filter explicitly because top-layer dialogs do not receive the page rendering filter. Light mode remains unchanged. Existing mobile layouts and hours saving behavior are unchanged.

Validation: 562 standard application tests passed, 39 optional database tests skipped. TypeScript and production build passed. Regression tests cover single-day fill, genuine one-slot/empty results, and retaining later days across the provider cap. A local static fixture using the actual calendar CSS verified the native modal appears dark with readable inputs and buttons. No production hours, messages, appointments or settings were changed. Not deployed as part of this follow-up.
