-- Nullable for historical records; no merchant/environment is guessed or backfilled.
ALTER TABLE payments ADD COLUMN square_merchant_id text;
ALTER TABLE payments ADD COLUMN square_location_id text;
ALTER TABLE payments ADD COLUMN square_environment text;
ALTER TABLE payments ADD CONSTRAINT payments_square_binding_check CHECK (
 (square_merchant_id IS NULL AND square_location_id IS NULL AND square_environment IS NULL) OR
 (provider='square' AND square_merchant_id IS NOT NULL AND square_location_id IS NOT NULL AND square_environment IS NOT NULL AND square_environment IN ('sandbox','production'))
);

-- Scheduling/catalog authorization does not imply permission to collect payments.
ALTER TABLE scheduling_connections ADD COLUMN square_payments_authorized boolean NOT NULL DEFAULT false;
ALTER TABLE scheduling_connections ADD COLUMN square_environment text;

CREATE UNIQUE INDEX payments_square_order_uidx ON payments(square_merchant_id,square_environment,provider_checkout_session_id) WHERE provider='square' AND square_merchant_id IS NOT NULL AND provider_checkout_session_id IS NOT NULL;
