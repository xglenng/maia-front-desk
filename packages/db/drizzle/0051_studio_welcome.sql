ALTER TABLE organizations
  ADD COLUMN welcome_pending boolean NOT NULL DEFAULT false,
  ADD COLUMN signup_source text,
  ADD COLUMN signup_source_detail text;
