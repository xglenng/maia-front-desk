-- 0027 already creates this table, its foreign keys, checks, and due index.
-- The generated 0028 duplicated that DDL, breaking every fresh journal replay.
-- Preserve this journal entry and verify its prerequisite instead of creating
-- the table twice. Previously applied entries are not replayed or rewritten.
DO $$
BEGIN
  IF to_regclass('owner_welcome_emails') IS NULL THEN
    RAISE EXCEPTION '0027_owner_welcome_emails must be applied before 0028';
  END IF;
END $$;
