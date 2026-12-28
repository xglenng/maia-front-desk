CREATE TABLE studio_sms_setups (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id),
  artist_id uuid NOT NULL,
  phone_number_id uuid,
  confirmed_by uuid NOT NULL,
  details_encrypted text,
  status text NOT NULL DEFAULT 'QUEUED',
  next_check_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (artist_id, organization_id) REFERENCES artists(id, organization_id),
  FOREIGN KEY (phone_number_id, organization_id) REFERENCES phone_numbers(id, organization_id),
  FOREIGN KEY (confirmed_by, organization_id) REFERENCES users(id, organization_id),
  CHECK (status IN ('QUEUED', 'PROCESSING', 'PENDING_REVIEW', 'APPROVED', 'ACTION_REQUIRED'))
);
CREATE INDEX studio_sms_setups_due_idx ON studio_sms_setups(next_check_at)
  WHERE status IN ('QUEUED', 'PENDING_REVIEW');
