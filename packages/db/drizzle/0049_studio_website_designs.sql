-- Store design drafts separately; existing public websites remain unchanged.
CREATE TABLE studio_website_designs (
 organization_id uuid PRIMARY KEY REFERENCES organizations(id),
 draft jsonb,
 published jsonb,
 version integer NOT NULL DEFAULT 0 CHECK (version>=0),
 published_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
