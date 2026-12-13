# Subscription feature visibility

The authenticated billing features endpoint is the source for UI feature visibility.
Starter includes client request forms and manual messaging, but no appointment
consent forms or AI. Professional includes consent forms. Premium includes AI;
Starter and Professional also support the separately purchased AI add-on.

The shared UI provider scopes its response to the current organization and aborts
stale requests. Paid controls remain hidden while the plan loads. Dashboard AI,
inbox AI controls, artist AI preferences, consent switches, and automation settings
follow these entitlements. Direct consent editor URLs show a plan notice. Signed
form history and client request forms remain accessible. Server-side checks remain
the authorization boundary; hiding controls grants no additional access.

No migration, subscription update, or production draft-mode change is required.
Legacy entitlements remain governed by the existing server policy.
