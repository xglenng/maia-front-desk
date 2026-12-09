# Conversation-based booking time prefill

Review booking now fills the studio-local date/time from a clear selection in the current accepted estimate conversation. The server examines the latest client reply and immediately preceding sent artist/owner/AI message after the estimate revision. A direct affirmative can refer to a single dated offer; an affirmative with its own explicit date/time can also supply the selection. Relative dates use the message timestamp in the studio timezone, not the current browser date.

The feature is deterministic and read-only. It does not call an AI provider, reserve slots, approve bookings, prepare payment links or send messages. The existing artist review checkbox and server-side approval checks remain required. The suggested value is editable. Incoming messages or estimate revisions close the open review and clear prior acceptance to prevent approving stale context.

Multiple offered times, missing dates or AM/PM, contradictory selections, conditions, expired times, unclear “next weekday” phrases, nonexistent or repeated daylight-saving times fall back to manual review. Existing linked appointment times continue to use the saved appointment. Customer text is parsed as data, never executed as instructions.

Validation: 572 standard application tests passed, with 40 optional database tests skipped; TypeScript and production build passed. Six added tests cover the exact reported noon exchange, message-relative dates, explicit dates and weekdays, conflicts and ambiguity, intervening messages/new revisions, and DST. No production records, bookings or messages were changed. This follow-up is not deployed yet.
