-- Extends the allowed timing; existing artists retain their settings and defaults.
-- Rollback requires first changing any artist configured for 2 hours to a supported timing.
ALTER TABLE "artists" DROP CONSTRAINT "artists_review_followup_hours_check";
--> statement-breakpoint
ALTER TABLE "artists" ADD CONSTRAINT "artists_review_followup_hours_check"
 CHECK ("review_followup_hours" IN (2, 24, 48, 72, 168));
