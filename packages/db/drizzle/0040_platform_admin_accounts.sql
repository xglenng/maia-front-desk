-- Studio users retain mandatory tenant membership. Platform-only accounts cannot
-- be attached to a tenant and are provisioned through operator tooling only.
ALTER TABLE users ALTER COLUMN organization_id DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE users ADD CONSTRAINT users_platform_account_scope CHECK (
 (role = 'PLATFORM_ADMIN' AND organization_id IS NULL) OR
 (role <> 'PLATFORM_ADMIN' AND organization_id IS NOT NULL)
);
