# Meta business portfolio Page discovery

## Problem and change

Embellished Studios authorization completed but `/me/accounts` returned no Pages. Facebook UI confirms Garrett has full control and the Page links to @embellished.studios. This establishes the failure location, not the exact Meta-side cause.

The OAuth request now includes `business_management`. Discovery paginates direct Pages, checks the grant, then paginates the user's authorized businesses and each business's `owned_pages` and `client_pages`. It deduplicates by Page ID and excludes assets without a Page access token. Only explicit permission errors (Meta codes 10/200) on individual portfolio edges are skipped. Token failures and provider failures surface rather than becoming an empty list.

Pagination reconstructs URLs on the fixed Graph origin from opaque cursors and never follows arbitrary provider `next` URLs. Requests use bearer headers rather than tokens in query parameters. Repeated cursors and excessive pagination fail closed.

Existing OAuth state, tenant/user/artist checks, encrypted short-lived candidates, explicit Page/channel selection, and exclusive routing ownership remain unchanged. Discovery does not subscribe accounts or send messages. The user must explicitly select the Page before existing connection code subscribes it.

## Release and verification

No schema or environment changes required. Production deployment requires owner approval per AGENTS.md. Reauthorization requires an action-time approval for the new business permission. Existing connections continue using their stored tokens; declining the new permission retains direct Page discovery.

After deployment, authorize only the intended business/Page/Instagram account. Select Embellished Studios for Val and both channels, then check health. Do not send test/customer messages without separate authorization. Connecting a live messaging webhook can allow future inbound traffic into Maia; inspect existing automation behavior before final connection if a strict no-outbound window is required.

Rollback: redeploy the prior application commit; existing stored connections are unaffected. Remove business access through Meta's settings if desired (do not revoke existing channels automatically).

## References

- https://developers.facebook.com/docs/business-management-apis/business-asset-management/guides/pages/
- https://developers.facebook.com/docs/business-management-apis/business-manager/get-started/

## Validation

- 15 channel tests passed, including portfolio fallback, pagination, deduplication, withheld permission, expired token, signature validation, candidate selection and tenant/artist ownership checks.
- TypeScript typecheck passed.
- Production build passed (includes Next.js lint/type validation); there is no separate lint script.
- Full suite: 521 passed, 9 failed, 36 skipped. The unchanged checkout reproduces the same 9 failures (516 passed before adding five discovery tests). Failures include unavailable `server-only`/database dependencies and existing source-policy assertions; the full suite is not green.
- Live business discovery and connection remain unverified until deployment and reauthorization.
