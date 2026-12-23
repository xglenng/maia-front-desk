-- Additive only: no existing studio or subscription is backfilled or modified.
CREATE TABLE studio_trials (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id),
  owner_id uuid NOT NULL,
  plan_id text NOT NULL CHECK (plan_id IN ('starter','professional','premium')),
  ai_addon boolean NOT NULL DEFAULT false,
  started_at timestamptz,
  expires_at timestamptz,
  checkout_started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT studio_trials_owner_tenant_fk FOREIGN KEY(owner_id,organization_id) REFERENCES users(id,organization_id),
  CONSTRAINT studio_trials_dates_check CHECK ((started_at IS NULL AND expires_at IS NULL) OR (started_at IS NOT NULL AND expires_at IS NOT NULL AND expires_at=started_at+interval '30 days')),
  CONSTRAINT studio_trials_addon_check CHECK (plan_id<>'premium' OR ai_addon=false)
);
CREATE TABLE studio_pilot_passes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  code_hash text NOT NULL UNIQUE CHECK (code_hash ~ '^[a-f0-9]{64}$'),
  plan_id text NOT NULL CHECK (plan_id IN ('starter','professional','premium')),
  ai_addon boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  redeemed_by uuid,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  CONSTRAINT studio_pilot_redeemer_tenant_fk FOREIGN KEY(redeemed_by,organization_id) REFERENCES users(id,organization_id),
  CONSTRAINT studio_pilot_dates_check CHECK (expires_at>created_at AND expires_at<=created_at+interval '180 days'),
  CONSTRAINT studio_pilot_redemption_check CHECK ((redeemed_by IS NULL)=(redeemed_at IS NULL)),
  CONSTRAINT studio_pilot_addon_check CHECK (plan_id<>'premium' OR ai_addon=false)
);
CREATE INDEX studio_pilot_passes_studio_idx ON studio_pilot_passes(organization_id);
