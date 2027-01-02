# Navigation continuity

The shared desktop sidebar and mobile navbar use Next.js Link so normal in-app navigation preserves SessionGate instead of reloading the document and flashing the initial session check. Authentication is still checked on protected route changes and enforced by API routes. Initial loads and manual browser reloads still check the session before showing protected content.

Inbox participates in the shared studio sidebar. On phones, an open conversation fits between the header and bottom navbar; neither navigation bar is hidden. Dashboard query parameters update Calendar and Clients when navigating without a document reload.

Validation: run npm test, npm run typecheck, and npm run build. Before release, check route transitions and open conversations at desktop and phone widths in both themes. No database migration or environment change is required.
