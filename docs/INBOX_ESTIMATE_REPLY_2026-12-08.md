# Estimate reply workflow

Saved approved estimates now expose Write estimate reply. It prepares editable text from the stored service/price/duration, opens the manual composer even when a Maia draft exists, and scrolls/focuses the reply field. It does not send or create a booking. Existing Send authorization, consent, Meta reply windows, closed-conversation, and apprentice review guards remain in place. Unsaved form edits do not change the prepared saved estimate.

The internal `[Human artist reply]` history marker is explicitly prohibited in model output and stripped from leading reply text before AI storage and manual delivery. Existing outgoing bubbles hide that leading marker without rewriting history. Customer inbound content is displayed unchanged.

Validation: reply formatting and estimate tests, typecheck, production build, and production UI prepare-only smoke test. No live message sends during testing.

Square mapping prerequisite errors now include Update Square service mapping, linking to Scheduling with the authorized conversation artist selected and the Service mappings anchor. Both missing mapping and mismatched duration errors offer this action. No scheduling, mapping or message changes occur by following the link.
