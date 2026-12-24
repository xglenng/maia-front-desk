# Resume setup after login or payment setup

Continue setup now prioritizes the signed-in user's saved wizard position over stale website-wizard progress. The banner describes that saved screen. Progress stays scoped by both organization and user, and explicit navigation to website setup remains available separately. This is same-browser resume; it does not synchronize progress across devices.

Session expiry redirects preserve validated onboarding stage/item and the selected payment artist. Password and passkey sign-in share `setupReturnPath`. The allowlist supports only known local setup/support destinations and strips provider credentials and unknown query parameters. Nested `next` values and external destinations are rejected. OAuth callbacks, authorization codes, state tokens and payment actions cannot become post-login destinations.

Square's artist-payment link includes a constrained payment-setup navigation context. If the integration requires a different canonical host, the redirect retains the selected artist and setup context. After sign-in, that context is saved under the authenticated user's progress key. The standalone payment page offers Return to payment setup. None of this context grants authorization; existing owner, tenant, OAuth-state, and provider checks remain in place.

The original re-login cause was not confirmed through a live Square authorization. It may reflect an expired session or a different configured callback host. Do not bypass authentication or exchange live provider credentials during verification.

Regression checks cover allowed login return paths, unsafe/open redirect inputs, canonical Square return context, and unauthorized artist access. Browser checks use a synthetic DRAFT studio, sign out/in, and Continue setup without connecting Square, sending messages, creating appointments, or making charges. No migration is required.
