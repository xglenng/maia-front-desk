ALTER TABLE studio_sms_setups
  ADD CONSTRAINT studio_sms_setups_reservation_status_check
  CHECK (status IN ('QUEUED', 'PROCESSING', 'NUMBER_ASSIGNED', 'PENDING_REVIEW', 'APPROVED', 'ACTION_REQUIRED'));
ALTER TABLE studio_sms_setups DROP CONSTRAINT IF EXISTS studio_sms_setups_status_check;
