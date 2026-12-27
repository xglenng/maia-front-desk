# Client-facing AI draft replies

AI instructions now require only the message addressed to the client, including when an inbound inquiry asks for a draft, example or test response. Draft status belongs in Maia's interface, not in the reply text. Existing read-only tools, factual grounding, consent and action restrictions are unchanged.

The shared reply formatter removes recognized draft introductions and labels at the beginning, associated outer dividers/code fences/quotes, and clearly identified editing notes at the end. It does not strip interior lines, service facts, amounts, times, signatures, or ordinary client-facing revision offers. Ambiguous revision offers are preserved unless an accompanying draft delimiter identifies them as assistant commentary. This is conservative cleanup rather than a general text rewriter.

New AI drafts are cleaned before persistence. Reading an existing pending draft returns a cleaned copy; it does not modify the stored event. If cleanup produces no client-facing message, draft creation fails safely and the owner can regenerate. The agent also rejects an empty formatted model response before attempting delivery.

Validation covers the exact observed Glenn Barber shop output, inline and Markdown draft labels, editing footers, quote/fence wrappers, legitimate revision offers, factual text preservation and idempotency. The isolated PostgreSQL inbox test verifies cleaned persistence, read-only cleanup of legacy drafts, empty-response failure, and continued unsent/draft-only behavior. Model transport was mocked; no production draft records or customer messages were changed.

No migration, environment or credential change is needed. Deploy only after approval. Rollback reverts formatting behavior without deleting or migrating data. Existing website request conversations remain draft-only with delivery blocked.
