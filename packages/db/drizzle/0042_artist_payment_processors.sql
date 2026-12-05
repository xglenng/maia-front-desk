-- Sandbox branch only. No production execution is authorized.
CREATE TABLE square_payment_connections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, artist_id uuid NOT NULL,
 merchant_id text NOT NULL, environment text NOT NULL CHECK(environment IN ('sandbox','production')), location_id text,
 access_token_encrypted text NOT NULL, refresh_token_encrypted text NOT NULL, expires_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'CONNECTED' CHECK(status IN ('CONNECTED','DISCONNECTED')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(artist_id,organization_id) REFERENCES artists(id,organization_id),
 UNIQUE(id,organization_id,artist_id),UNIQUE(id,organization_id),UNIQUE(organization_id,artist_id,merchant_id,environment)
);
CREATE TABLE artist_payment_settings (
 artist_id uuid PRIMARY KEY,organization_id uuid NOT NULL,processor text NOT NULL,square_connection_id uuid,
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(artist_id,organization_id) REFERENCES artists(id,organization_id),
 FOREIGN KEY(square_connection_id,organization_id,artist_id) REFERENCES square_payment_connections(id,organization_id,artist_id),
 CHECK(processor IN ('STRIPE','SQUARE') AND (processor<>'SQUARE' OR square_connection_id IS NOT NULL))
);
ALTER TABLE payments ADD COLUMN square_connection_id uuid;
ALTER TABLE payments ADD CONSTRAINT payments_square_connection_tenant_fk FOREIGN KEY(square_connection_id,organization_id) REFERENCES square_payment_connections(id,organization_id);
ALTER TABLE studio_invoices
 ADD COLUMN payment_processor text NOT NULL DEFAULT 'STRIPE', ADD COLUMN square_connection_id uuid,
 ADD COLUMN square_merchant_id text,ADD COLUMN square_location_id text,ADD COLUMN square_environment text,
 ADD COLUMN square_invoice_id text,ADD COLUMN square_order_id text,ADD COLUMN square_customer_id text,ADD COLUMN square_payment_id text,
 ADD COLUMN provider_refund_id text,ADD COLUMN refunded_cents integer NOT NULL DEFAULT 0,
 ADD COLUMN refund_requested_by_user_id uuid,ADD COLUMN refund_requested_at timestamptz;
ALTER TABLE studio_invoices ADD CONSTRAINT invoice_square_connection_tenant_fk FOREIGN KEY(square_connection_id,organization_id,artist_id) REFERENCES square_payment_connections(id,organization_id,artist_id);
ALTER TABLE studio_invoices ADD CONSTRAINT invoice_refund_user_tenant_fk FOREIGN KEY(refund_requested_by_user_id,organization_id) REFERENCES users(id,organization_id);
ALTER TABLE studio_invoices ADD CONSTRAINT studio_invoice_provider_check CHECK(
 (payment_processor='STRIPE' AND square_connection_id IS NULL) OR
 (payment_processor='SQUARE' AND square_connection_id IS NOT NULL AND square_merchant_id IS NOT NULL AND square_location_id IS NOT NULL AND square_environment IN ('sandbox','production') AND stripe_account_id IS NULL AND stripe_invoice_id IS NULL)
);
ALTER TABLE studio_invoices ADD CONSTRAINT studio_invoice_refund_amount_check CHECK(refunded_cents BETWEEN 0 AND total_cents);
ALTER TABLE studio_invoices DROP CONSTRAINT IF EXISTS studio_invoice_status_check;
ALTER TABLE studio_invoices DROP CONSTRAINT IF EXISTS studio_invoices_status_check;
ALTER TABLE studio_invoices ADD CONSTRAINT studio_invoice_status_check CHECK(status IN ('DRAFT','ISSUING','OPEN','PAID','VOID','UNCOLLECTIBLE','REFUND_PENDING','REFUNDED','REFUND_REVIEW'));
CREATE UNIQUE INDEX studio_invoice_square_reference_uidx ON studio_invoices(square_environment,square_merchant_id,square_invoice_id);
CREATE UNIQUE INDEX studio_invoice_square_order_uidx ON studio_invoices(square_environment,square_merchant_id,square_order_id);
-- Existing Stripe invoices remain Stripe; no payment credentials are copied or inferred.
