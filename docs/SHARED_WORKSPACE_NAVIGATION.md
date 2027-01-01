# Shared workspace navigation

Checkout, Inbox, Items & services, and Transactions now use the established studio navigation wrapper, alongside Invoices and Settings. Exact and nested routes are matched with a slash boundary so similarly named public paths do not inherit the studio shell. The current desktop link is highlighted.

Mobile navigation stays visible when an Inbox conversation is open. The fixed conversation ends above the bottom navigation, leaving the reply composer usable. On tablet widths, the conversation starts after the 64px icon sidebar. Checkout's existing action-bar offset already keeps it above mobile navigation. Checkout and Inbox highlight their own mobile tab without also selecting More; Items, Transactions, and other secondary pages use More.

No authentication, tenant queries, messaging, booking, or payment operations were changed. The shared wrapper continues to use the signed-in session and authorized dashboard endpoint. No migration or environment changes are needed. Deployment requires approval; rollback consists of reverting the release commit.

Validation: production build/type/lint checks and whitespace checks passed. Full suite: 725 tests, 668 passed, 57 skipped. Targeted navigation/render tests: nine passed. Actual pages/components were inspected with synthetic API fixtures in an isolated local browser at desktop 1440×1000 and mobile 390×844, in light and dark mode; tablet conversation/sidebar clearance was checked at 800×1000. Checked current navigation, mobile navbar visibility, horizontal fit, checkout action-bar clearance, and the open conversation reply composer. No production data, messages, booking approvals, or charges were created.
