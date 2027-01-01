# Shared typography and invoice navigation

## Changes

The signed-in app uses the calendar toolbar's system font stack. Shared controls, labels, table headings, and navigation use semibold text; body copy retains a lighter weight. A CSS custom property replaces hard-coded Arial on the app layout, onboarding, compliance/SMS screens, help, waivers, and the session header. The appointment editor explicitly shares the same font, including dialog controls. Public pages retain their existing fallback and studio design fonts.

The invoices page now shows a neutral loading state while its first request is pending. It only shows the payment setup introduction after a successful response confirms that payments are not ready and there are no invoices to review. Request failures stay on the normal error-handling screen. The invoice setup introduction no longer uses the full-screen flow marker that hides session/mobile navigation.

Invoices and nested invoice routes now use the existing shared studio sidebar. The invoice link is marked as current; dashboard and calendar links remain available. Public invoice/payment paths are excluded from this sidebar rule.

## Validation

- Reviewed the user's recording: payment setup introduction visible at approximately 1.8 seconds before the invoice list replaces it.
- Four regression tests cover initial loading markup, invoice/public route boundaries, current navigation and Draft label, and setup introduction chrome visibility.
- Full suite: 720 tests, 663 passed, 57 skipped, zero failures.
- Production build, type/lint checks, and whitespace checks passed.
- Isolated browser preview: real calendar/appointment components and shared controls at 1440×1000 and 390×844 in light/dark; controls compute to system font and 600 weight with no horizontal dialog overflow.
- Real invoice page and shared navigation rendered with synthetic read-only API responses, including a delayed first invoice response: loading stays neutral, list retains desktop sidebar, and actual session-shell mobile navigation stays visible in light/dark without horizontal overflow.

No live data or settings were changed. No messages, bookings, approvals, invoices, or charges were created. No migrations or environment changes are needed. Deployment requires approval; rollback is a code rollback only. The broader font change can affect line wrapping and should receive a live smoke check after deployment.
