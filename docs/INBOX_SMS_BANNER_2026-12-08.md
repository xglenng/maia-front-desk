# Compact, dismissible inbox SMS number

The SMS-number shortcut inherited a growing flex rule, allowing it to consume the fixed-height mobile conversation view. Direct setup notices now have `flex: 0 0 auto`; the number banner is compact, and informational setup banners are hidden while a mobile conversation is open.

Added an accessible Dismiss SMS number banner control. It reuses the setup-shortcut localStorage preference, keyed by organization and user, separate from the SMS/social setup dismissals. Dismissal persists across reloads on that browser/device; clearing site storage or using another device resets it. Storage failures fall back to dismissal for the current visit. The SMS number remains available in Settings → SMS setup.

No API, database, messaging, consent, routing or AI-mode changes. Validation: typecheck, production build, mobile layout and actual dismissal/reload in the production UI. No messages sent during verification.
