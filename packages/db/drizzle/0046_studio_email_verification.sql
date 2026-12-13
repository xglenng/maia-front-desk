CREATE TABLE studio_email_verifications (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id),
  owner_id uuid NOT NULL,
  email text NOT NULL,
  token_hash text UNIQUE,
  expires_at timestamptz,
  verified_at timestamptz,
  last_requested_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT studio_email_verifications_owner_tenant_fk FOREIGN KEY(owner_id,organization_id) REFERENCES users(id,organization_id),
  CONSTRAINT studio_email_verifications_token_check CHECK ((token_hash IS NULL AND expires_at IS NULL) OR (token_hash ~ '^[a-f0-9]{64}$' AND expires_at IS NOT NULL))
);
