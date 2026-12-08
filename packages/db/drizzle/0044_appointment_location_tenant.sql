-- Bring the journal path into parity with the existing Drizzle schema/snapshot.
-- This fails closed if historical rows point at another tenant's location.
-- Review such rows before any approved deployment; never repair by deleting data.
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_location_id_tenant_fk"
  FOREIGN KEY ("location_id", "organization_id") REFERENCES "studio_locations"("id", "organization_id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "appointments" DROP CONSTRAINT "appointments_location_id_fk";
-- Rollback only under separately reviewed approval: restore the old FK before
-- removing this composite FK. No application data or columns are removed here.
