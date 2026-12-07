# Safe automation cron failure logging

The standalone Render cron runner now emits one JSON error event containing only an allowlisted code, fixed stage, optional numeric HTTP status, and optional recognized network error code. It classifies missing configuration, DNS/socket/TLS errors (including nested Node fetch causes and bounded AggregateError causes), aborts, timeouts, non-success HTTP responses, invalid JSON, and invalid response shape. Unexpected exceptions produce only UNEXPECTED_ERROR/runner.

Raw exception messages, stacks, headers, endpoint URLs, response bodies, hostnames, secrets, IDs, customer details and arbitrary error fields are never logged. Success logging remains aggregate-only; unrecognized status strings are counted as UNKNOWN instead of becoming log keys.

The URL, HTTP method, authorization mechanism, timeout, redirect policy, schedule, and nonzero failure exit behavior are unchanged. Each run still makes exactly one POST. There is no automatic retry because a response failure can happen after the server has already accepted work.

Validation uses node --check and six node:test cases, including nine failure scenarios, no-request configuration failure, bounded cyclic causes, malicious exception/status fields, aggregate success, and exactly-one-request assertions. Every HTTP operation in these tests is mocked. Typecheck runs on the main checkout; the cron runtime uses only Node built-ins.

Deployment targets only the existing maia-automations cron service and its existing branch. Render's build command checks syntax; a deploy updates future scheduled runs. Do not POST to /cron-jobs/.../runs, manually invoke the runner, call the automation endpoint, or send customer messages to verify this logging release. Keep the normal schedule unchanged. Verify the deployment status and deployed commit read-only. The same script/test changes are retained on main for future releases.
