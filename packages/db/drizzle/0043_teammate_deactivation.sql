ALTER TABLE artists ADD COLUMN deactivated_at timestamptz;
--> statement-breakpoint
CREATE FUNCTION maia_guard_deactivated_artist() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.deactivated_at IS NOT NULL AND (NEW.booking_enabled OR NEW.receptionist_enabled) THEN
  RAISE EXCEPTION 'Deactivated teammates cannot accept bookings or enable Maia' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER artists_deactivation_guard BEFORE INSERT OR UPDATE ON artists FOR EACH ROW EXECUTE FUNCTION maia_guard_deactivated_artist();
--> statement-breakpoint
CREATE FUNCTION maia_guard_deactivated_booking() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE disabled_at timestamptz;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.artist_id IS NOT DISTINCT FROM OLD.artist_id AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
    AND NEW.starts_at IS NOT DISTINCT FROM OLD.starts_at AND NEW.ends_at IS NOT DISTINCT FROM OLD.ends_at THEN RETURN NEW; END IF;
 END IF;
 SELECT deactivated_at INTO disabled_at FROM artists WHERE id=NEW.artist_id AND organization_id=NEW.organization_id FOR SHARE;
 IF disabled_at IS NOT NULL THEN RAISE EXCEPTION 'Booking is disabled for this teammate' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER appointments_deactivation_guard BEFORE INSERT OR UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION maia_guard_deactivated_booking();
