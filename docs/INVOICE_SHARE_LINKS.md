# Invoice sharing links

New links use a compact, versioned AES-GCM token containing fixed-width organization and invoice UUIDs and the SHA-256 payment URL reference. Existing JSON tokens remain accepted. Both formats retain tenant binding, payment-link invalidation, and public status restrictions. No database migration is required. Rollbacks must retain the v2 decoder after new links have been sent.

The landing page includes the studio public name and active logo in Open Graph metadata. SMS places the link on its own line. Preview cards depend on the receiving messaging app and its security settings; SMS cannot force an iMessage-style card. Studio display names come from public_name, falling back to the legal organization name.
