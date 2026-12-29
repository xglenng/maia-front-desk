-- Synthetic staging bootstrap only; not a production migration.
-- schema-source-sha256: 01eccbd8f0dfc1f88013785635451c93f9dd5bbda1a33bbf656091a29abfdeba
CREATE TABLE "a2p_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"messaging_service_id" uuid NOT NULL,
	"twilio_account_id" uuid NOT NULL,
	"provider_campaign_sid" text,
	"status" text DEFAULT 'NOT_STARTED' NOT NULL,
	"errors" jsonb,
	"submitted_at" timestamp,
	"approved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "a2p_campaigns_messaging_service_id_unique" UNIQUE("messaging_service_id"),
	CONSTRAINT "a2p_campaigns_provider_campaign_sid_unique" UNIQUE("provider_campaign_sid")
);
--> statement-breakpoint
CREATE TABLE "agent_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_run_id" uuid NOT NULL,
	"tool_name" text NOT NULL,
	"arguments" jsonb NOT NULL,
	"result" jsonb,
	"success" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"latency_ms" integer,
	"success" boolean DEFAULT true NOT NULL,
	"error" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"location_id" uuid,
	"conversation_id" uuid,
	"service_id" uuid,
	"starts_at" timestamp NOT NULL,
	"ends_at" timestamp NOT NULL,
	"status" text DEFAULT 'TENTATIVE' NOT NULL,
	"price_cents" integer,
	"deposit_cents" integer,
	"deposit_status" text DEFAULT 'PENDING' NOT NULL,
	"payment_provider" text,
	"hold_expires_at" timestamp,
	"completed_at" timestamp with time zone,
	"schedule_revision" integer DEFAULT 0 NOT NULL,
	"calendar_event_id" text,
	"scheduling_provider" text,
	"provider_booking_id" text,
	"notes" text,
	"is_walk_in" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "appointments_schedule_revision_check" CHECK ("appointments"."schedule_revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "artist_clients" (
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "artist_consent_forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"mode" text DEFAULT 'HOSTED' NOT NULL,
	"slug" text NOT NULL,
	"external_url" text,
	"external_verified_at" timestamp with time zone,
	"public_call_to_action_url" text,
	"inbound_flow_verified_at" timestamp with time zone,
	"confirmation_text" text,
	"external_ingest_token_hash" text,
	"disclosure_text" text NOT NULL,
	"disclosure_version" integer DEFAULT 1 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artist_consent_forms_artist_id_unique" UNIQUE("artist_id"),
	CONSTRAINT "artist_consent_forms_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "artist_payment_settings" (
	"artist_id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"processor" text NOT NULL,
	"square_connection_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artist_payment_processor_check" CHECK ("artist_payment_settings"."processor" IN ('STRIPE','SQUARE') AND ("artist_payment_settings"."processor" <> 'SQUARE' OR "artist_payment_settings"."square_connection_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "artists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid,
	"display_name" text NOT NULL,
	"bio" text,
	"calendar_color" text,
	"deactivated_at" timestamp with time zone,
	"booking_enabled" boolean DEFAULT true NOT NULL,
	"requires_supervisor_approval" boolean DEFAULT false NOT NULL,
	"minimum_price_cents" integer DEFAULT 15000 NOT NULL,
	"hourly_rate_cents" integer DEFAULT 20000 NOT NULL,
	"ai_mode" text DEFAULT 'ASSISTED' NOT NULL,
	"response_length" text DEFAULT 'SHORT' NOT NULL,
	"receptionist_enabled" boolean DEFAULT true NOT NULL,
	"receptionist_tone" text DEFAULT 'WARM' NOT NULL,
	"receptionist_greeting" text,
	"receptionist_instructions" text,
	"sms_response_delay_seconds" integer DEFAULT 0 NOT NULL,
	"meta_response_delay_seconds" integer DEFAULT 0 NOT NULL,
	"web_response_delay_seconds" integer DEFAULT 0 NOT NULL,
	"venmo_enabled" boolean DEFAULT false NOT NULL,
	"venmo_username" text,
	"venmo_payment_url" text,
	"venmo_payment_instructions" text,
	"appointment_reminder_enabled" boolean DEFAULT false NOT NULL,
	"appointment_reminder_minutes" integer DEFAULT 1440 NOT NULL,
	"appointment_reminder_short_notice_mode" text DEFAULT 'SKIP' NOT NULL,
	"appointment_waiver_send_enabled" boolean DEFAULT false NOT NULL,
	"appointment_waiver_send_minutes" integer DEFAULT 60 NOT NULL,
	"aftercare_followup_enabled" boolean DEFAULT false NOT NULL,
	"aftercare_followup_hours" integer DEFAULT 24 NOT NULL,
	"review_followup_enabled" boolean DEFAULT false NOT NULL,
	"review_followup_hours" integer DEFAULT 24 NOT NULL,
	"google_review_url" text,
	"review_followup_message" text,
	CONSTRAINT "artists_calendar_color_check" CHECK ("artists"."calendar_color" IS NULL OR "artists"."calendar_color" IN ('#006AFF','#008A42','#C66B00','#8053C4','#C73564','#007F86','#B83C30','#596579')),
	CONSTRAINT "artists_receptionist_tone_check" CHECK ("artists"."receptionist_tone" IN ('WARM', 'PROFESSIONAL', 'FRIENDLY')),
	CONSTRAINT "artists_sms_response_delay_check" CHECK ("artists"."sms_response_delay_seconds" IN (0, 60, 120, 300)),
	CONSTRAINT "artists_meta_response_delay_check" CHECK ("artists"."meta_response_delay_seconds" IN (0, 60, 120, 300)),
	CONSTRAINT "artists_web_response_delay_check" CHECK ("artists"."web_response_delay_seconds" = 0),
	CONSTRAINT "artists_appointment_reminder_minutes_check" CHECK ("artists"."appointment_reminder_minutes" IN (120, 360, 720, 1440, 2880)),
	CONSTRAINT "artists_appointment_reminder_short_notice_check" CHECK ("artists"."appointment_reminder_short_notice_mode" IN ('SKIP', 'SEND_AFTER_DELAY')),
	CONSTRAINT "artists_appointment_waiver_send_minutes_check" CHECK ("artists"."appointment_waiver_send_minutes" IN (60, 120, 240, 360, 720)),
	CONSTRAINT "artists_aftercare_followup_hours_check" CHECK ("artists"."aftercare_followup_hours" IN (12, 24, 48, 72)),
	CONSTRAINT "artists_review_followup_hours_check" CHECK ("artists"."review_followup_hours" IN (2, 24, 48, 72, 168))
);
--> statement-breakpoint
CREATE TABLE "auth_credentials" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"password_hash" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_login_attempts" (
	"key" text PRIMARY KEY NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_oauth_states" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_passkey_challenges" (
	"browser_hash" text PRIMARY KEY NOT NULL,
	"operation" text NOT NULL,
	"challenge" text NOT NULL,
	"user_id" uuid,
	"session_hash" text,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "auth_passkey_challenges_operation_check" CHECK (("auth_passkey_challenges"."operation" = 'registration' AND "auth_passkey_challenges"."user_id" IS NOT NULL AND "auth_passkey_challenges"."session_hash" IS NOT NULL) OR ("auth_passkey_challenges"."operation" = 'authentication' AND "auth_passkey_challenges"."user_id" IS NULL AND "auth_passkey_challenges"."session_hash" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "auth_passkeys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"credential_id" text NOT NULL,
	"public_key" "bytea" NOT NULL,
	"counter" bigint NOT NULL,
	"device_type" text NOT NULL,
	"backed_up" boolean NOT NULL,
	"transports" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "auth_passkeys_credential_id_unique" UNIQUE("credential_id"),
	CONSTRAINT "auth_passkeys_counter_check" CHECK ("auth_passkeys"."counter" >= 0),
	CONSTRAINT "auth_passkeys_device_type_check" CHECK ("auth_passkeys"."device_type" IN ('singleDevice','multiDevice'))
);
--> statement-breakpoint
CREATE TABLE "auth_password_resets" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "auth_password_resets_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "automation_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"appointment_id" uuid,
	"conversation_id" uuid,
	"result_message_id" uuid,
	"dedupe_key" text NOT NULL,
	"type" text NOT NULL,
	"channel" text DEFAULT 'SMS' NOT NULL,
	"run_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"locked_at" timestamp with time zone,
	"lock_expires_at" timestamp with time zone,
	"lock_token" uuid,
	"last_error_code" text,
	"completed_at" timestamp with time zone,
	"payload" jsonb,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "automation_jobs_lifecycle_check" CHECK ("automation_jobs"."status" IN ('PENDING', 'PROCESSING', 'SENDING', 'RETRY', 'COMPLETED', 'FAILED', 'DELIVERY_UNKNOWN', 'CANCELLED')),
	CONSTRAINT "automation_jobs_attempts_check" CHECK ("automation_jobs"."attempt_count" >= 0 AND "automation_jobs"."max_attempts" >= 1)
);
--> statement-breakpoint
CREATE TABLE "availability_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"day_of_week" integer NOT NULL,
	"start_minute" integer NOT NULL,
	"end_minute" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_inquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"consent_form_id" uuid NOT NULL,
	"service_id" uuid,
	"inquiry" text NOT NULL,
	"reference_image_url" text,
	"status" text DEFAULT 'NEW' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "business_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"category" text NOT NULL,
	"rule" text NOT NULL,
	"visibility" text DEFAULT 'AI_INTERNAL' NOT NULL,
	"priority" integer DEFAULT 100 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "business_rules_visibility_check" CHECK ("business_rules"."visibility" IN ('CLIENT_VISIBLE', 'AI_INTERNAL'))
);
--> statement-breakpoint
CREATE TABLE "calendar_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"provider" text DEFAULT 'google' NOT NULL,
	"calendar_id" text,
	"access_token_encrypted" text,
	"refresh_token_encrypted" text,
	"expires_at" timestamp,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calendar_time_off" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"starts_at" timestamp NOT NULL,
	"ends_at" timestamp NOT NULL,
	"label" text DEFAULT 'Time off' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_time_off_range_check" CHECK ("calendar_time_off"."ends_at">"calendar_time_off"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "channel_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_account_id" text NOT NULL,
	"display_name" text NOT NULL,
	"access_token_encrypted" text,
	"metadata" jsonb,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"last_checked_at" timestamp with time zone,
	"last_webhook_at" timestamp with time zone,
	"last_error" text,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "checkout_card_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"cart_hash" text NOT NULL,
	"stripe_account_id" text NOT NULL,
	"livemode" boolean NOT NULL,
	"session_id" text,
	"payment_intent_id" text,
	"lines" jsonb NOT NULL,
	"subtotal_cents" integer NOT NULL,
	"tax_cents" integer NOT NULL,
	"tip_cents" integer NOT NULL,
	"total_cents" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkout_card_status_check" CHECK ("checkout_card_attempts"."status" IN ('PENDING','PAID','EXPIRED')),
	CONSTRAINT "checkout_card_amount_check" CHECK ("checkout_card_attempts"."subtotal_cents" >= 0 AND "checkout_card_attempts"."tax_cents" >= 0 AND "checkout_card_attempts"."tip_cents" >= 0 AND "checkout_card_attempts"."total_cents" = "checkout_card_attempts"."subtotal_cents"+"checkout_card_attempts"."tax_cents"+"checkout_card_attempts"."tip_cents" AND "checkout_card_attempts"."total_cents" BETWEEN 1 AND 100000000)
);
--> statement-breakpoint
CREATE TABLE "checkout_sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"lines" jsonb NOT NULL,
	"subtotal_cents" integer NOT NULL,
	"tax_cents" integer NOT NULL,
	"tip_cents" integer NOT NULL,
	"total_cents" integer NOT NULL,
	"tender" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "checkout_sales_subtotal_check" CHECK ("checkout_sales"."subtotal_cents" >= 0),
	CONSTRAINT "checkout_sales_tax_check" CHECK ("checkout_sales"."tax_cents" >= 0),
	CONSTRAINT "checkout_sales_tip_check" CHECK ("checkout_sales"."tip_cents" >= 0),
	CONSTRAINT "checkout_sales_total_check" CHECK ("checkout_sales"."total_cents" = "checkout_sales"."subtotal_cents" + "checkout_sales"."tax_cents" + "checkout_sales"."tip_cents" AND "checkout_sales"."total_cents" BETWEEN 1 AND 100000000),
	CONSTRAINT "checkout_sales_tender_check" CHECK ("checkout_sales"."tender" IN ('CASH','EXTERNAL','CARD'))
);
--> statement-breakpoint
CREATE TABLE "client_channel_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_user_id" text NOT NULL,
	"username" text,
	"profile_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text,
	"email" text,
	"phone" text,
	"date_of_birth" date,
	"notes" text,
	"sms_opt_in" boolean DEFAULT false NOT NULL,
	"sms_consent_status" text DEFAULT 'NOT_REQUESTED' NOT NULL,
	"sms_consent_captured_at" timestamp with time zone,
	"marketing_opt_in" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"provider_customer_id" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compliance_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"phase" text NOT NULL,
	"action" text NOT NULL,
	"status" text NOT NULL,
	"provider_sid" text,
	"details" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compliance_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"business_name" text NOT NULL,
	"business_address" text NOT NULL,
	"contact_email" text NOT NULL,
	"website_url" text NOT NULL,
	"sms_enabled" boolean DEFAULT false NOT NULL,
	"legal_pages_accepted_at" timestamp,
	"privacy_policy_url" text,
	"terms_url" text,
	"business_type" text,
	"business_registration_type" text DEFAULT 'EIN',
	"business_registration_number_encrypted" text,
	"business_registration_number_last4" text,
	"contact_first_name" text,
	"contact_last_name" text,
	"contact_phone" text,
	"representative_business_title" text,
	"representative_job_position" text,
	"address_line_1" text,
	"address_line_2" text,
	"city" text,
	"region" text,
	"postal_code" text,
	"country_code" text DEFAULT 'US',
	"industry" text,
	"business_identity" text DEFAULT 'direct_customer',
	"business_regions" text DEFAULT 'USA_AND_CANADA',
	"company_type" text DEFAULT 'private',
	"brand_type" text DEFAULT 'STANDARD',
	"campaign_use_case" text,
	"campaign_description" text,
	"message_flow" text,
	"sample_messages" jsonb,
	"opt_in_keywords" jsonb,
	"help_message" text,
	"opt_out_message" text,
	"has_embedded_links" boolean DEFAULT false NOT NULL,
	"has_embedded_phone_numbers" boolean DEFAULT false NOT NULL,
	"subscriber_opt_in" boolean DEFAULT true NOT NULL,
	"submitted_at" timestamp,
	"last_status_checked_at" timestamp,
	"twilio_customer_profile_sid" text,
	"twilio_trust_product_sid" text,
	"twilio_brand_sid" text,
	"twilio_campaign_sid" text,
	"twilio_artifacts" jsonb,
	"provider_errors" jsonb,
	"customer_profile_status" text,
	"trust_product_status" text,
	"brand_status" text,
	"activated_at" timestamp,
	"status" text DEFAULT 'NOT_STARTED' NOT NULL,
	"status_message" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "compliance_profiles_organization_id_unique" UNIQUE("organization_id")
);
--> statement-breakpoint
CREATE TABLE "consent_form_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"form_id" uuid NOT NULL,
	"name" text NOT NULL,
	"audience" text NOT NULL,
	"definition" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"base_version" integer NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consent_drafts_revision_check" CHECK ("consent_form_drafts"."revision" > 0 AND "consent_form_drafts"."base_version" >= 0),
	CONSTRAINT "consent_drafts_audience_check" CHECK ("consent_form_drafts"."audience" IN ('ANY','ADULT','MINOR'))
);
--> statement-breakpoint
CREATE TABLE "consent_form_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"form_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"name" text NOT NULL,
	"audience" text NOT NULL,
	"definition" jsonb NOT NULL,
	"template_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consent_versions_number_check" CHECK ("consent_form_versions"."version" > 0),
	CONSTRAINT "consent_versions_audience_check" CHECK ("consent_form_versions"."audience" IN ('ANY','ADULT','MINOR')),
	CONSTRAINT "consent_versions_hash_check" CHECK ("consent_form_versions"."content_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "conversation_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" uuid,
	"action" text NOT NULL,
	"from_mode" text,
	"to_mode" text,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"channel_connection_id" uuid,
	"external_participant_id" text,
	"channel" text NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"ai_enabled" boolean DEFAULT true NOT NULL,
	"ai_reply_mode" text,
	"unread_count" integer DEFAULT 0 NOT NULL,
	"inbound_version" integer DEFAULT 0 NOT NULL,
	"last_inbound_at" timestamp with time zone,
	"last_read_at" timestamp with time zone,
	"human_takeover_at" timestamp with time zone,
	"human_takeover_by_user_id" uuid,
	"last_message_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "conversations_ai_reply_mode_check" CHECK ("conversations"."ai_reply_mode" IS NULL OR "conversations"."ai_reply_mode" IN ('DRAFT', 'ASSISTED'))
);
--> statement-breakpoint
CREATE TABLE "external_waiver_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"waiver_form_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"client_id" uuid,
	"native_version_id" uuid,
	"tracking_token_hash" text NOT NULL,
	"provider_submission_id" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"delivery_channel" text DEFAULT 'SMS' NOT NULL,
	"due_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"last_reminder_at" timestamp with time zone,
	"provider_metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "external_waiver_assignments_tracking_token_hash_unique" UNIQUE("tracking_token_hash")
);
--> statement-breakpoint
CREATE TABLE "external_waiver_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"user_id" uuid,
	"action" text NOT NULL,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "external_waiver_forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"connection_id" uuid,
	"provider" text NOT NULL,
	"external_form_id" text,
	"name" text NOT NULL,
	"form_url" text NOT NULL,
	"category" text DEFAULT 'GENERAL' NOT NULL,
	"audience" text DEFAULT 'ANY' NOT NULL,
	"artist_id" uuid,
	"service_id" uuid,
	"priority" integer DEFAULT 100 NOT NULL,
	"completion_mode" text DEFAULT 'MANUAL' NOT NULL,
	"collects_medical_data" boolean DEFAULT false NOT NULL,
	"metadata" jsonb,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoice_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legal_customer_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"legal_customer_id" uuid NOT NULL,
	"twilio_account_id" uuid NOT NULL,
	"verified_by_user_id" uuid NOT NULL,
	"verified_at" timestamp with time zone NOT NULL,
	"verification_reference" text NOT NULL,
	CONSTRAINT "legal_customer_accounts_legal_customer_id_unique" UNIQUE("legal_customer_id"),
	CONSTRAINT "legal_customer_accounts_twilio_account_id_unique" UNIQUE("twilio_account_id"),
	CONSTRAINT "legal_customer_accounts_reference_check" CHECK (length(btrim("legal_customer_accounts"."verification_reference")) > 0)
);
--> statement-breakpoint
CREATE TABLE "legal_customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"customer_type" text NOT NULL,
	"legal_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legal_customers_organization_id_unique" UNIQUE("organization_id"),
	CONSTRAINT "legal_customers_type_check" CHECK ("legal_customers"."customer_type" IN ('STUDIO', 'INDEPENDENT_BUSINESS')),
	CONSTRAINT "legal_customers_name_check" CHECK (length(btrim("legal_customers"."legal_name")) > 0)
);
--> statement-breakpoint
CREATE TABLE "legal_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"type" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"effective_date" date NOT NULL,
	"generated_at" timestamp DEFAULT now() NOT NULL,
	"reviewed_at" timestamp,
	"accepted_at" timestamp,
	"published_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"sender_type" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"external_message_id" text,
	"metadata" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_connection_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"payload_encrypted" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"timezone" text DEFAULT 'America/Denver' NOT NULL,
	"public_name" text,
	"public_phone" text,
	"public_email" text,
	"website" text,
	"welcome_pending" boolean DEFAULT false NOT NULL,
	"signup_source" text,
	"signup_source_detail" text,
	"industries" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"staff_term" text DEFAULT 'artist' NOT NULL,
	"consent_forms_enabled" boolean DEFAULT true NOT NULL,
	"request_forms_enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "owner_welcome_emails" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"lock_token" uuid,
	"lock_expires_at" timestamp with time zone,
	"first_send_at" timestamp with time zone,
	"email_payload" jsonb,
	"last_error_code" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_welcome_emails_status_check" CHECK ("owner_welcome_emails"."status" IN ('PENDING','PROCESSING','RETRY','SENT','FAILED','DELIVERY_UNKNOWN')),
	CONSTRAINT "owner_welcome_emails_attempt_check" CHECK ("owner_welcome_emails"."attempt_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"provider" text DEFAULT 'stripe' NOT NULL,
	"square_connection_id" uuid,
	"square_merchant_id" text,
	"square_location_id" text,
	"square_environment" text,
	"stripe_account_id" text,
	"checkout_url" text,
	"purpose" text DEFAULT 'DEPOSIT' NOT NULL,
	"provider_checkout_session_id" text,
	"provider_checkout_link_id" text,
	"provider_payment_intent_id" text,
	"refunded_cents" integer DEFAULT 0 NOT NULL,
	"provider_refund_id" text,
	"refund_requested_by_user_id" uuid,
	"refund_requested_at" timestamp with time zone,
	"amount_cents" integer NOT NULL,
	"tip_cents" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"currency" text DEFAULT 'usd' NOT NULL,
	"confirmation_method" text,
	"confirmed_by_user_id" uuid,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payments_square_binding_check" CHECK (("payments"."square_merchant_id" IS NULL AND "payments"."square_location_id" IS NULL AND "payments"."square_environment" IS NULL) OR ("payments"."provider"='square' AND "payments"."square_merchant_id" IS NOT NULL AND "payments"."square_location_id" IS NOT NULL AND "payments"."square_environment" IS NOT NULL AND "payments"."square_environment" IN ('sandbox','production'))),
	CONSTRAINT "payments_refund_amount_check" CHECK ("payments"."refunded_cents" >= 0 AND "payments"."refunded_cents" <= "payments"."amount_cents"),
	CONSTRAINT "payments_tip_amount_check" CHECK ("payments"."tip_cents" >= 0 AND "payments"."tip_cents" <= "payments"."amount_cents"),
	CONSTRAINT "payments_confirmation_method_check" CHECK ("payments"."confirmation_method" IS NULL OR "payments"."confirmation_method" IN ('SQUARE_WEBHOOK', 'STRIPE_WEBHOOK', 'MANUAL')),
	CONSTRAINT "payments_manual_confirmation_audit_check" CHECK ("payments"."confirmation_method" IS DISTINCT FROM 'MANUAL' OR ("payments"."confirmed_by_user_id" IS NOT NULL AND "payments"."confirmed_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "phone_number_port_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"twilio_account_id" uuid NOT NULL,
	"messaging_service_id" uuid NOT NULL,
	"temporary_phone_number_id" uuid,
	"phone_number" text NOT NULL,
	"number_type" text,
	"portability_status" text DEFAULT 'NOT_CHECKED' NOT NULL,
	"pin_required" boolean DEFAULT false NOT NULL,
	"carrier_account_number_encrypted" text,
	"carrier_pin_encrypted" text,
	"carrier_customer_name" text,
	"carrier_account_phone" text,
	"billing_street" text,
	"billing_street_2" text,
	"billing_city" text,
	"billing_region" text,
	"billing_postal_code" text,
	"billing_country" text DEFAULT 'US',
	"authorized_representative" text,
	"authorized_representative_email" text,
	"voice_forward_to" text,
	"provider_document_sid" text,
	"provider_request_sid" text,
	"provider_phone_number_sid" text,
	"support_ticket_id" text,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"rejection_reason_code" text,
	"rejection_reason" text,
	"target_port_date" date,
	"confirmed_port_at" timestamp with time zone,
	"provider_payload" jsonb,
	"submitted_at" timestamp,
	"completed_at" timestamp,
	"last_status_checked_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "phone_number_port_requests_provider_request_sid_unique" UNIQUE("provider_request_sid")
);
--> statement-breakpoint
CREATE TABLE "phone_numbers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"phone_number" text NOT NULL,
	"provider" text DEFAULT 'twilio' NOT NULL,
	"twilio_account_id" uuid,
	"twilio_phone_number_sid" text,
	"twilio_messaging_service_sid" text,
	"compliance_status" text DEFAULT 'NOT_REGISTERED' NOT NULL,
	"lifecycle_role" text DEFAULT 'PRIMARY' NOT NULL,
	"is_primary" boolean DEFAULT true NOT NULL,
	"retire_after" timestamp,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "phone_numbers_phone_number_unique" UNIQUE("phone_number"),
	CONSTRAINT "phone_numbers_twilio_phone_number_sid_unique" UNIQUE("twilio_phone_number_sid")
);
--> statement-breakpoint
CREATE TABLE "request_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"field_id" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_length" integer NOT NULL,
	"sha256" text NOT NULL,
	"encrypted_image" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_attachments_size_check" CHECK ("request_attachments"."byte_length" BETWEEN 1 AND 2097152),
	CONSTRAINT "request_attachments_type_check" CHECK ("request_attachments"."content_type" = 'image/jpeg'),
	CONSTRAINT "request_attachments_hash_check" CHECK ("request_attachments"."sha256" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "request_forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"name" text NOT NULL,
	"request_type" text NOT NULL,
	"definition" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"token_hash" text NOT NULL,
	"token_encrypted" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_forms_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "request_forms_type_check" CHECK ("request_forms"."request_type" IN ('PIERCING_REQUEST','TATTOO_REQUEST','HAIR_REQUEST','NAILS_REQUEST','ESTHETICS_REQUEST','BARBER_REQUEST','MASSAGE_REQUEST','GENERAL_REQUEST')),
	CONSTRAINT "request_forms_version_check" CHECK ("request_forms"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "request_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"form_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"request_type" text NOT NULL,
	"client_name" text NOT NULL,
	"definition" jsonb NOT NULL,
	"answers" jsonb NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_submissions_type_check" CHECK ("request_submissions"."request_type" IN ('PIERCING_REQUEST','TATTOO_REQUEST','HAIR_REQUEST','NAILS_REQUEST','ESTHETICS_REQUEST','BARBER_REQUEST','MASSAGE_REQUEST','GENERAL_REQUEST')),
	CONSTRAINT "request_submissions_hash_check" CHECK ("request_submissions"."payload_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "retail_items" (
	"artist_id" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" text,
	"sku" text,
	"price_cents" integer,
	"tax_basis_points" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "retail_items_price_check" CHECK ("retail_items"."price_cents" BETWEEN 1 AND 100000000),
	CONSTRAINT "retail_items_tax_check" CHECK ("retail_items"."tax_basis_points" BETWEEN 0 AND 10000)
);
--> statement-breakpoint
CREATE TABLE "scheduling_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"square_payments_authorized" boolean DEFAULT false NOT NULL,
	"square_environment" text,
	"provider" text NOT NULL,
	"external_account_id" text NOT NULL,
	"account_name" text,
	"access_token_encrypted" text NOT NULL,
	"refresh_token_encrypted" text,
	"expires_at" timestamp with time zone,
	"location_id" text,
	"location_timezone" text,
	"team_member_id" text,
	"status" text DEFAULT 'CONNECTED' NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_provider_mappings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"scheduling_connection_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"location_id" text NOT NULL,
	"external_service_variation_id" text NOT NULL,
	"external_service_variation_version" bigint,
	"external_team_member_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"service_type" text NOT NULL,
	"category" text,
	"name" text NOT NULL,
	"description" text,
	"duration_minutes" integer NOT NULL,
	"pricing_type" text NOT NULL,
	"base_price_cents" integer,
	"hourly_rate_cents" integer,
	"starting_at" boolean DEFAULT false NOT NULL,
	"deposit_type" text DEFAULT 'NONE' NOT NULL,
	"deposit_amount_cents" integer,
	"deposit_percent" integer,
	"payment_provider" text DEFAULT 'SQUARE' NOT NULL,
	"requires_consultation" boolean DEFAULT false NOT NULL,
	"requires_artist_approval" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sms_consent_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"consent_form_id" uuid NOT NULL,
	"phone" text NOT NULL,
	"consented" boolean NOT NULL,
	"source" text NOT NULL,
	"source_url" text NOT NULL,
	"disclosure_text" text NOT NULL,
	"disclosure_version" integer NOT NULL,
	"privacy_policy_url" text NOT NULL,
	"terms_url" text NOT NULL,
	"privacy_document_version" integer,
	"terms_document_version" integer,
	"ip_address" text,
	"user_agent" text,
	"external_submission_id" text,
	"metadata" jsonb,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "square_catalog_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"merchant_id" text NOT NULL,
	"access_token_encrypted" text NOT NULL,
	"refresh_token_encrypted" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'CONNECTED' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "square_catalog_oauth_states" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "square_payment_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"merchant_id" text NOT NULL,
	"environment" text NOT NULL,
	"location_id" text,
	"access_token_encrypted" text NOT NULL,
	"refresh_token_encrypted" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'CONNECTED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "square_payment_connection_env_check" CHECK ("square_payment_connections"."environment" IN ('sandbox','production')),
	CONSTRAINT "square_payment_connection_status_check" CHECK ("square_payment_connections"."status" IN ('CONNECTED','DISCONNECTED'))
);
--> statement-breakpoint
CREATE TABLE "staff_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"invited_by_user_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_invitations_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "studio_activation_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"user_id" uuid,
	"action" text NOT NULL,
	"status" text NOT NULL,
	"details" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_activations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"number_strategy" text DEFAULT 'TEMPORARY' NOT NULL,
	"inbound_sms_tested_at" timestamp with time zone,
	"outbound_sms_tested_at" timestamp with time zone,
	"voice_tested_at" timestamp with time zone,
	"status" text DEFAULT 'IN_PROGRESS' NOT NULL,
	"activated_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "studio_activations_artist_id_unique" UNIQUE("artist_id")
);
--> statement-breakpoint
CREATE TABLE "studio_aftercare" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"location_id" uuid,
	"service_type" text,
	"category" text,
	"title" text NOT NULL,
	"instructions" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_business_hours" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"day_of_week" integer NOT NULL,
	"start_minute" integer NOT NULL,
	"end_minute" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_business_hours_weekday_check" CHECK ("studio_business_hours"."day_of_week" BETWEEN 0 AND 6),
	CONSTRAINT "studio_business_hours_start_check" CHECK ("studio_business_hours"."start_minute" BETWEEN 0 AND 1439),
	CONSTRAINT "studio_business_hours_end_check" CHECK ("studio_business_hours"."end_minute" BETWEEN 1 AND 1440),
	CONSTRAINT "studio_business_hours_valid_range_check" CHECK ("studio_business_hours"."start_minute" < "studio_business_hours"."end_minute")
);
--> statement-breakpoint
CREATE TABLE "studio_email_verifications" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text,
	"expires_at" timestamp with time zone,
	"verified_at" timestamp with time zone,
	"last_requested_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_email_verifications_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "studio_email_verifications_token_check" CHECK (("studio_email_verifications"."token_hash" IS NULL AND "studio_email_verifications"."expires_at" IS NULL) OR ("studio_email_verifications"."token_hash" ~ '^[a-f0-9]{64}$' AND "studio_email_verifications"."expires_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "studio_faqs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"location_id" uuid,
	"category" text,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_invoices" (
	"payment_processor" text DEFAULT 'STRIPE' NOT NULL,
	"square_connection_id" uuid,
	"square_merchant_id" text,
	"square_location_id" text,
	"square_environment" text,
	"square_invoice_id" text,
	"square_order_id" text,
	"square_customer_id" text,
	"square_payment_id" text,
	"provider_refund_id" text,
	"refunded_cents" integer DEFAULT 0 NOT NULL,
	"refund_requested_by_user_id" uuid,
	"refund_requested_at" timestamp with time zone,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"client_id" uuid,
	"sms_status" text DEFAULT 'NOT_SENT' NOT NULL,
	"sms_provider_id" text,
	"email_status" text DEFAULT 'NOT_SENT' NOT NULL,
	"email_provider_id" text,
	"client_name" text NOT NULL,
	"client_email" text NOT NULL,
	"lines" jsonb NOT NULL,
	"total_cents" integer NOT NULL,
	"due_days" integer DEFAULT 30 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"stripe_account_id" text,
	"stripe_invoice_id" text,
	"issuing_at" timestamp with time zone,
	"hosted_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_invoice_sms_status_check" CHECK ("studio_invoices"."sms_status" IN ('NOT_SENT','SENDING','SENT','UNKNOWN')),
	CONSTRAINT "studio_invoice_email_status_check" CHECK ("studio_invoices"."email_status" IN ('NOT_SENT','SENDING','SENT','UNKNOWN')),
	CONSTRAINT "studio_invoice_due_days_check" CHECK ("studio_invoices"."due_days" BETWEEN 1 AND 90),
	CONSTRAINT "studio_invoice_total_check" CHECK ("studio_invoices"."total_cents" BETWEEN 1 AND 100000000),
	CONSTRAINT "studio_invoice_status_check" CHECK ("studio_invoices"."status" IN ('DRAFT','ISSUING','OPEN','PAID','VOID','UNCOLLECTIBLE','REFUND_PENDING','REFUNDED','REFUND_REVIEW')),
	CONSTRAINT "studio_invoice_provider_check" CHECK (("studio_invoices"."payment_processor"='STRIPE' AND "studio_invoices"."square_connection_id" IS NULL) OR ("studio_invoices"."payment_processor"='SQUARE' AND "studio_invoices"."square_connection_id" IS NOT NULL AND "studio_invoices"."square_merchant_id" IS NOT NULL AND "studio_invoices"."square_location_id" IS NOT NULL AND "studio_invoices"."square_environment" IN ('sandbox','production') AND "studio_invoices"."stripe_account_id" IS NULL AND "studio_invoices"."stripe_invoice_id" IS NULL)),
	CONSTRAINT "studio_invoice_refund_amount_check" CHECK ("studio_invoices"."refunded_cents" BETWEEN 0 AND "studio_invoices"."total_cents")
);
--> statement-breakpoint
CREATE TABLE "studio_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"address_line_1" text,
	"address_line_2" text,
	"city" text,
	"region" text,
	"postal_code" text,
	"country" text,
	"phone" text,
	"email" text,
	"timezone" text NOT NULL,
	"business_hours_configured" boolean DEFAULT false NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_logo_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"content_type" text DEFAULT 'image/webp' NOT NULL,
	"byte_length" integer NOT NULL,
	"sha256" text NOT NULL,
	"data" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_logo_assets_content_type_check" CHECK ("studio_logo_assets"."content_type" = 'image/webp'),
	CONSTRAINT "studio_logo_assets_byte_length_check" CHECK ("studio_logo_assets"."byte_length" BETWEEN 1 AND 524288)
);
--> statement-breakpoint
CREATE TABLE "studio_payment_accounts" (
	"livemode" boolean DEFAULT false NOT NULL,
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"stripe_account_id" text NOT NULL,
	"charges_enabled" boolean DEFAULT false NOT NULL,
	"payouts_enabled" boolean DEFAULT false NOT NULL,
	"details_submitted" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "studio_payment_accounts_stripe_account_id_unique" UNIQUE("stripe_account_id")
);
--> statement-breakpoint
CREATE TABLE "twilio_account_creation_intents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"legal_customer_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"requested_by_user_id" uuid NOT NULL,
	"twilio_account_id" uuid,
	"status" text DEFAULT 'INTENT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "twilio_account_creation_intents_organization_id_unique" UNIQUE("organization_id"),
	CONSTRAINT "account_creation_state_check" CHECK (("twilio_account_creation_intents"."status" = 'INTENT' AND "twilio_account_creation_intents"."twilio_account_id" IS NULL AND "twilio_account_creation_intents"."completed_at" IS NULL) OR ("twilio_account_creation_intents"."status" = 'COMPLETED' AND "twilio_account_creation_intents"."twilio_account_id" IS NOT NULL AND "twilio_account_creation_intents"."completed_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "twilio_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"account_sid" text NOT NULL,
	"auth_token_encrypted" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "twilio_accounts_artist_id_unique" UNIQUE("artist_id"),
	CONSTRAINT "twilio_accounts_account_sid_unique" UNIQUE("account_sid")
);
--> statement-breakpoint
CREATE TABLE "twilio_messaging_services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"twilio_account_id" uuid NOT NULL,
	"service_sid" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "twilio_messaging_services_artist_id_unique" UNIQUE("artist_id"),
	CONSTRAINT "twilio_messaging_services_service_sid_unique" UNIQUE("service_sid")
);
--> statement-breakpoint
CREATE TABLE "twilio_provision_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"twilio_account_id" uuid NOT NULL,
	"step" text NOT NULL,
	"status" text DEFAULT 'INTENT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by_user_id" uuid,
	"review_reference" text,
	"reviewed_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	CONSTRAINT "twilio_provision_operations_review_check" CHECK (("twilio_provision_operations"."reviewed_at" IS NULL AND "twilio_provision_operations"."reviewed_by_user_id" IS NULL AND "twilio_provision_operations"."review_reference" IS NULL) OR ("twilio_provision_operations"."reviewed_at" IS NOT NULL AND "twilio_provision_operations"."reviewed_by_user_id" IS NOT NULL AND "twilio_provision_operations"."review_reference" IS NOT NULL AND length(btrim("twilio_provision_operations"."review_reference")) > 0 AND "twilio_provision_operations"."status" = 'COMPLETED')),
	CONSTRAINT "twilio_provision_operations_status_check" CHECK ("twilio_provision_operations"."status" IN ('INTENT', 'COMPLETED')),
	CONSTRAINT "twilio_provision_operations_step_check" CHECK ("twilio_provision_operations"."step" IN ('SERVICE', 'NUMBER', 'ASSOCIATE'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"role" text DEFAULT 'OWNER' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_platform_account_scope" CHECK (("users"."role" = 'PLATFORM_ADMIN' AND "users"."organization_id" IS NULL) OR ("users"."role" <> 'PLATFORM_ADMIN' AND "users"."organization_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "waiver_identity_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"field_id" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_length" integer NOT NULL,
	"sha256" text NOT NULL,
	"encrypted_image" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waiver_identity_documents_size_check" CHECK ("waiver_identity_documents"."byte_length" > 0 AND "waiver_identity_documents"."byte_length" <= 2097152),
	CONSTRAINT "waiver_identity_documents_type_check" CHECK ("waiver_identity_documents"."content_type" = 'image/jpeg'),
	CONSTRAINT "waiver_identity_documents_hash_check" CHECK ("waiver_identity_documents"."sha256" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "waiver_provider_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"label" text NOT NULL,
	"credentials_encrypted" text,
	"settings" jsonb,
	"webhook_secret_hash" text,
	"webhook_secret_encrypted" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "waiver_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"client_id" uuid,
	"waiver_template_id" uuid NOT NULL,
	"signed_name" text NOT NULL,
	"signature_data" text,
	"signed_at" timestamp DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"document_hash" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "waiver_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"body" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "appointments_id_organization_uidx" ON "appointments" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "artist_clients_artist_client_uidx" ON "artist_clients" USING btree ("artist_id","client_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "artist_consent_forms_id_organization_uidx" ON "artist_consent_forms" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "artists_id_organization_uidx" ON "artists" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE INDEX "auth_passkey_challenges_expiry_idx" ON "auth_passkey_challenges" USING btree ("expires_at");
--> statement-breakpoint
CREATE INDEX "auth_passkeys_user_idx" ON "auth_passkeys" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "auth_sessions_token_user_uidx" ON "auth_sessions" USING btree ("token_hash","user_id");
--> statement-breakpoint
CREATE INDEX "automation_jobs_appointment_status_idx" ON "automation_jobs" USING btree ("appointment_id","status");
--> statement-breakpoint
CREATE UNIQUE INDEX "automation_jobs_organization_dedupe_uidx" ON "automation_jobs" USING btree ("organization_id","dedupe_key");
--> statement-breakpoint
CREATE INDEX "automation_jobs_due_idx" ON "automation_jobs" USING btree ("status","run_at","id");
--> statement-breakpoint
CREATE INDEX "automation_jobs_conversation_idx" ON "automation_jobs" USING btree ("conversation_id","status");
--> statement-breakpoint
CREATE UNIQUE INDEX "automation_jobs_result_message_uidx" ON "automation_jobs" USING btree ("result_message_id") WHERE "automation_jobs"."result_message_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "calendar_time_off_artist_range_idx" ON "calendar_time_off" USING btree ("organization_id","artist_id","starts_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "channel_connections_id_organization_uidx" ON "channel_connections" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "channel_connections_provider_account_uidx" ON "channel_connections" USING btree ("provider","external_account_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "checkout_card_request_idx" ON "checkout_card_attempts" USING btree ("organization_id","request_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "checkout_card_session_idx" ON "checkout_card_attempts" USING btree ("session_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "checkout_sales_request_idx" ON "checkout_sales" USING btree ("organization_id","request_id");
--> statement-breakpoint
CREATE INDEX "checkout_sales_artist_idx" ON "checkout_sales" USING btree ("organization_id","artist_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "clients_id_organization_uidx" ON "clients" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "consent_drafts_form_uidx" ON "consent_form_drafts" USING btree ("organization_id","form_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "consent_versions_form_number_uidx" ON "consent_form_versions" USING btree ("organization_id","form_id","version");
--> statement-breakpoint
CREATE UNIQUE INDEX "consent_versions_id_form_org_uidx" ON "consent_form_versions" USING btree ("id","form_id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_id_organization_uidx" ON "conversations" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "external_waiver_assignments_id_organization_uidx" ON "external_waiver_assignments" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "external_waiver_forms_id_organization_uidx" ON "external_waiver_forms" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_notifications_recipient_uidx" ON "invoice_notifications" USING btree ("invoice_id","user_id");
--> statement-breakpoint
CREATE INDEX "invoice_notifications_user_created_idx" ON "invoice_notifications" USING btree ("organization_id","user_id","created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "legal_customers_id_organization_uidx" ON "legal_customers" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE INDEX "owner_welcome_emails_due_idx" ON "owner_welcome_emails" USING btree ("status","run_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "payments_square_order_uidx" ON "payments" USING btree ("square_merchant_id","square_environment","provider_checkout_session_id") WHERE "payments"."provider"='square' AND "payments"."square_merchant_id" IS NOT NULL AND "payments"."provider_checkout_session_id" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "phone_numbers_id_organization_uidx" ON "phone_numbers" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "request_attachments_submission_field_uidx" ON "request_attachments" USING btree ("submission_id","field_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "request_forms_id_organization_uidx" ON "request_forms" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "request_notifications_recipient_uidx" ON "request_notifications" USING btree ("submission_id","user_id");
--> statement-breakpoint
CREATE INDEX "request_notifications_user_created_idx" ON "request_notifications" USING btree ("organization_id","user_id","created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "request_submissions_id_organization_uidx" ON "request_submissions" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "request_submissions_form_replay_uidx" ON "request_submissions" USING btree ("form_id","idempotency_key");
--> statement-breakpoint
CREATE INDEX "retail_items_org_idx" ON "retail_items" USING btree ("organization_id","artist_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "scheduling_connections_id_organization_uidx" ON "scheduling_connections" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "scheduling_connections_organization_artist_uidx" ON "scheduling_connections" USING btree ("organization_id","artist_id");
--> statement-breakpoint
CREATE INDEX "scheduling_connections_tenant_status_idx" ON "scheduling_connections" USING btree ("organization_id","status");
--> statement-breakpoint
CREATE UNIQUE INDEX "service_provider_mappings_connection_service_location_uidx" ON "service_provider_mappings" USING btree ("scheduling_connection_id","service_id","location_id");
--> statement-breakpoint
CREATE INDEX "service_provider_mappings_tenant_service_idx" ON "service_provider_mappings" USING btree ("organization_id","artist_id","service_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "services_id_organization_uidx" ON "services" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "square_catalog_connections_artist_uidx" ON "square_catalog_connections" USING btree ("organization_id","artist_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "square_payment_connection_identity_uidx" ON "square_payment_connections" USING btree ("id","organization_id","artist_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "square_payment_connection_org_uidx" ON "square_payment_connections" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "square_payment_connection_merchant_uidx" ON "square_payment_connections" USING btree ("organization_id","artist_id","merchant_id","environment");
--> statement-breakpoint
CREATE INDEX "staff_invitations_artist_idx" ON "staff_invitations" USING btree ("organization_id","artist_id");
--> statement-breakpoint
CREATE INDEX "studio_aftercare_organization_idx" ON "studio_aftercare" USING btree ("organization_id","active","sort_order");
--> statement-breakpoint
CREATE INDEX "studio_business_hours_location_day_idx" ON "studio_business_hours" USING btree ("organization_id","location_id","day_of_week");
--> statement-breakpoint
CREATE INDEX "studio_faqs_organization_idx" ON "studio_faqs" USING btree ("organization_id","active","sort_order");
--> statement-breakpoint
CREATE UNIQUE INDEX "studio_invoices_id_organization_uidx" ON "studio_invoices" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "studio_invoices_request_idx" ON "studio_invoices" USING btree ("organization_id","request_id");
--> statement-breakpoint
CREATE INDEX "studio_invoices_artist_idx" ON "studio_invoices" USING btree ("organization_id","artist_id","created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "studio_invoice_square_reference_uidx" ON "studio_invoices" USING btree ("square_environment","square_merchant_id","square_invoice_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "studio_invoice_square_order_uidx" ON "studio_invoices" USING btree ("square_environment","square_merchant_id","square_order_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "studio_locations_id_organization_idx" ON "studio_locations" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE INDEX "studio_locations_organization_idx" ON "studio_locations" USING btree ("organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "studio_locations_one_primary_per_org_idx" ON "studio_locations" USING btree ("organization_id") WHERE "studio_locations"."is_primary" = true;
--> statement-breakpoint
CREATE UNIQUE INDEX "studio_logo_assets_id_organization_uidx" ON "studio_logo_assets" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "studio_logo_assets_one_active_per_org_uidx" ON "studio_logo_assets" USING btree ("organization_id") WHERE "studio_logo_assets"."active" = true;
--> statement-breakpoint
CREATE UNIQUE INDEX "twilio_accounts_id_organization_uidx" ON "twilio_accounts" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "twilio_messaging_services_id_organization_uidx" ON "twilio_messaging_services" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "twilio_provision_operations_step_uidx" ON "twilio_provision_operations" USING btree ("organization_id","artist_id","step");
--> statement-breakpoint
CREATE UNIQUE INDEX "users_id_organization_uidx" ON "users" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "users_normalized_email_uidx" ON "users" USING btree (lower(btrim("email")));
--> statement-breakpoint
CREATE UNIQUE INDEX "waiver_identity_documents_assignment_uidx" ON "waiver_identity_documents" USING btree ("assignment_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "waiver_provider_connections_id_organization_uidx" ON "waiver_provider_connections" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "waiver_submissions_id_organization_uidx" ON "waiver_submissions" USING btree ("id","organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "waiver_templates_id_organization_uidx" ON "waiver_templates" USING btree ("id","organization_id");
--> statement-breakpoint
ALTER TABLE "a2p_campaigns" ADD CONSTRAINT "a2p_campaigns_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "a2p_campaigns" ADD CONSTRAINT "a2p_campaigns_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "a2p_campaigns" ADD CONSTRAINT "a2p_campaigns_messaging_service_id_twilio_messaging_services_id_fk" FOREIGN KEY ("messaging_service_id") REFERENCES "public"."twilio_messaging_services"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "a2p_campaigns" ADD CONSTRAINT "a2p_campaigns_twilio_account_id_twilio_accounts_id_fk" FOREIGN KEY ("twilio_account_id") REFERENCES "public"."twilio_accounts"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "a2p_campaigns" ADD CONSTRAINT "a2p_campaigns_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "a2p_campaigns" ADD CONSTRAINT "a2p_campaigns_messaging_service_id_tenant_fk" FOREIGN KEY ("messaging_service_id","organization_id") REFERENCES "public"."twilio_messaging_services"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "a2p_campaigns" ADD CONSTRAINT "a2p_campaigns_twilio_account_id_tenant_fk" FOREIGN KEY ("twilio_account_id","organization_id") REFERENCES "public"."twilio_accounts"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_actions" ADD CONSTRAINT "agent_actions_agent_run_id_agent_runs_id_fk" FOREIGN KEY ("agent_run_id") REFERENCES "public"."agent_runs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_client_id_tenant_fk" FOREIGN KEY ("client_id","organization_id") REFERENCES "public"."clients"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_service_id_tenant_fk" FOREIGN KEY ("service_id","organization_id") REFERENCES "public"."services"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_location_id_tenant_fk" FOREIGN KEY ("location_id","organization_id") REFERENCES "public"."studio_locations"("id","organization_id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artist_clients" ADD CONSTRAINT "artist_clients_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artist_clients" ADD CONSTRAINT "artist_clients_artist_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artist_clients" ADD CONSTRAINT "artist_clients_client_tenant_fk" FOREIGN KEY ("client_id","organization_id") REFERENCES "public"."clients"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artist_consent_forms" ADD CONSTRAINT "artist_consent_forms_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artist_consent_forms" ADD CONSTRAINT "artist_consent_forms_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artist_consent_forms" ADD CONSTRAINT "artist_consent_forms_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artist_payment_settings" ADD CONSTRAINT "artist_payment_settings_artist_id_organization_id_artists_id_organization_id_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artist_payment_settings" ADD CONSTRAINT "artist_payment_settings_square_connection_id_organization_id_artist_id_square_payment_connections_id_organization_id_artist_id_fk" FOREIGN KEY ("square_connection_id","organization_id","artist_id") REFERENCES "public"."square_payment_connections"("id","organization_id","artist_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artists" ADD CONSTRAINT "artists_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artists" ADD CONSTRAINT "artists_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artists" ADD CONSTRAINT "artists_user_id_tenant_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_credentials" ADD CONSTRAINT "auth_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_oauth_states" ADD CONSTRAINT "auth_oauth_states_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_oauth_states" ADD CONSTRAINT "auth_oauth_states_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_oauth_states" ADD CONSTRAINT "auth_oauth_states_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_oauth_states" ADD CONSTRAINT "auth_oauth_states_user_id_tenant_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_oauth_states" ADD CONSTRAINT "auth_oauth_states_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_passkey_challenges" ADD CONSTRAINT "auth_passkey_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_passkey_challenges" ADD CONSTRAINT "auth_passkey_challenges_session_owner_fk" FOREIGN KEY ("session_hash","user_id") REFERENCES "public"."auth_sessions"("token_hash","user_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_passkeys" ADD CONSTRAINT "auth_passkeys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_password_resets" ADD CONSTRAINT "auth_password_resets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "automation_jobs" ADD CONSTRAINT "automation_jobs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "automation_jobs" ADD CONSTRAINT "automation_jobs_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "automation_jobs" ADD CONSTRAINT "automation_jobs_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "automation_jobs" ADD CONSTRAINT "automation_jobs_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "automation_jobs" ADD CONSTRAINT "automation_jobs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "automation_jobs" ADD CONSTRAINT "automation_jobs_result_message_id_messages_id_fk" FOREIGN KEY ("result_message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "automation_jobs" ADD CONSTRAINT "automation_jobs_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "automation_jobs" ADD CONSTRAINT "automation_jobs_client_id_tenant_fk" FOREIGN KEY ("client_id","organization_id") REFERENCES "public"."clients"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "automation_jobs" ADD CONSTRAINT "automation_jobs_appointment_id_tenant_fk" FOREIGN KEY ("appointment_id","organization_id") REFERENCES "public"."appointments"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "automation_jobs" ADD CONSTRAINT "automation_jobs_conversation_id_tenant_fk" FOREIGN KEY ("conversation_id","organization_id") REFERENCES "public"."conversations"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_consent_form_id_artist_consent_forms_id_fk" FOREIGN KEY ("consent_form_id") REFERENCES "public"."artist_consent_forms"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_client_id_tenant_fk" FOREIGN KEY ("client_id","organization_id") REFERENCES "public"."clients"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_consent_form_id_tenant_fk" FOREIGN KEY ("consent_form_id","organization_id") REFERENCES "public"."artist_consent_forms"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_service_id_tenant_fk" FOREIGN KEY ("service_id","organization_id") REFERENCES "public"."services"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "business_rules" ADD CONSTRAINT "business_rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "business_rules" ADD CONSTRAINT "business_rules_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "business_rules" ADD CONSTRAINT "business_rules_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calendar_connections" ADD CONSTRAINT "calendar_connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calendar_connections" ADD CONSTRAINT "calendar_connections_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calendar_connections" ADD CONSTRAINT "calendar_connections_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calendar_time_off" ADD CONSTRAINT "calendar_time_off_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calendar_time_off" ADD CONSTRAINT "calendar_time_off_artist_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "channel_connections" ADD CONSTRAINT "channel_connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "channel_connections" ADD CONSTRAINT "channel_connections_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "channel_connections" ADD CONSTRAINT "channel_connections_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkout_card_attempts" ADD CONSTRAINT "checkout_card_attempts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkout_card_attempts" ADD CONSTRAINT "checkout_card_attempts_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkout_card_attempts" ADD CONSTRAINT "checkout_card_attempts_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkout_card_attempts" ADD CONSTRAINT "checkout_card_attempts_artist_id_organization_id_artists_id_organization_id_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkout_sales" ADD CONSTRAINT "checkout_sales_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkout_sales" ADD CONSTRAINT "checkout_sales_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkout_sales" ADD CONSTRAINT "checkout_sales_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "checkout_sales" ADD CONSTRAINT "checkout_sales_artist_id_organization_id_artists_id_organization_id_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "client_channel_identities" ADD CONSTRAINT "client_channel_identities_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "client_channel_identities" ADD CONSTRAINT "client_channel_identities_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "client_channel_identities" ADD CONSTRAINT "client_channel_identities_connection_id_channel_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."channel_connections"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "client_channel_identities" ADD CONSTRAINT "client_channel_identities_client_id_tenant_fk" FOREIGN KEY ("client_id","organization_id") REFERENCES "public"."clients"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "client_channel_identities" ADD CONSTRAINT "client_channel_identities_connection_id_tenant_fk" FOREIGN KEY ("connection_id","organization_id") REFERENCES "public"."channel_connections"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "compliance_events" ADD CONSTRAINT "compliance_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "compliance_profiles" ADD CONSTRAINT "compliance_profiles_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "consent_form_drafts" ADD CONSTRAINT "consent_form_drafts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "consent_form_drafts" ADD CONSTRAINT "consent_drafts_form_tenant_fk" FOREIGN KEY ("form_id","organization_id") REFERENCES "public"."external_waiver_forms"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "consent_form_drafts" ADD CONSTRAINT "consent_drafts_user_tenant_fk" FOREIGN KEY ("updated_by_user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "consent_form_versions" ADD CONSTRAINT "consent_form_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "consent_form_versions" ADD CONSTRAINT "consent_versions_form_tenant_fk" FOREIGN KEY ("form_id","organization_id") REFERENCES "public"."external_waiver_forms"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "consent_form_versions" ADD CONSTRAINT "consent_versions_template_tenant_fk" FOREIGN KEY ("template_id","organization_id") REFERENCES "public"."waiver_templates"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "consent_form_versions" ADD CONSTRAINT "consent_versions_user_tenant_fk" FOREIGN KEY ("created_by_user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversation_events" ADD CONSTRAINT "conversation_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversation_events" ADD CONSTRAINT "conversation_events_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversation_events" ADD CONSTRAINT "conversation_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversation_events" ADD CONSTRAINT "conversation_events_conversation_id_tenant_fk" FOREIGN KEY ("conversation_id","organization_id") REFERENCES "public"."conversations"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversation_events" ADD CONSTRAINT "conversation_events_user_id_tenant_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_channel_connection_id_channel_connections_id_fk" FOREIGN KEY ("channel_connection_id") REFERENCES "public"."channel_connections"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_human_takeover_by_user_id_users_id_fk" FOREIGN KEY ("human_takeover_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_client_id_tenant_fk" FOREIGN KEY ("client_id","organization_id") REFERENCES "public"."clients"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_channel_connection_id_tenant_fk" FOREIGN KEY ("channel_connection_id","organization_id") REFERENCES "public"."channel_connections"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_human_takeover_by_user_id_tenant_fk" FOREIGN KEY ("human_takeover_by_user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_assignments" ADD CONSTRAINT "external_waiver_assignments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_assignments" ADD CONSTRAINT "external_waiver_assignments_waiver_form_id_external_waiver_forms_id_fk" FOREIGN KEY ("waiver_form_id") REFERENCES "public"."external_waiver_forms"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_assignments" ADD CONSTRAINT "external_waiver_assignments_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_assignments" ADD CONSTRAINT "external_waiver_assignments_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_assignments" ADD CONSTRAINT "waiver_assignment_native_version_fk" FOREIGN KEY ("native_version_id","waiver_form_id","organization_id") REFERENCES "public"."consent_form_versions"("id","form_id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_assignments" ADD CONSTRAINT "external_waiver_assignments_waiver_form_id_tenant_fk" FOREIGN KEY ("waiver_form_id","organization_id") REFERENCES "public"."external_waiver_forms"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_assignments" ADD CONSTRAINT "external_waiver_assignments_appointment_id_tenant_fk" FOREIGN KEY ("appointment_id","organization_id") REFERENCES "public"."appointments"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_assignments" ADD CONSTRAINT "external_waiver_assignments_client_id_tenant_fk" FOREIGN KEY ("client_id","organization_id") REFERENCES "public"."clients"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_events" ADD CONSTRAINT "external_waiver_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_events" ADD CONSTRAINT "external_waiver_events_assignment_id_external_waiver_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."external_waiver_assignments"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_events" ADD CONSTRAINT "external_waiver_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_events" ADD CONSTRAINT "external_waiver_events_assignment_id_tenant_fk" FOREIGN KEY ("assignment_id","organization_id") REFERENCES "public"."external_waiver_assignments"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_events" ADD CONSTRAINT "external_waiver_events_user_id_tenant_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_forms" ADD CONSTRAINT "external_waiver_forms_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_forms" ADD CONSTRAINT "external_waiver_forms_connection_id_waiver_provider_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."waiver_provider_connections"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_forms" ADD CONSTRAINT "external_waiver_forms_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_forms" ADD CONSTRAINT "external_waiver_forms_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_forms" ADD CONSTRAINT "external_waiver_forms_connection_id_tenant_fk" FOREIGN KEY ("connection_id","organization_id") REFERENCES "public"."waiver_provider_connections"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_forms" ADD CONSTRAINT "external_waiver_forms_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "external_waiver_forms" ADD CONSTRAINT "external_waiver_forms_service_id_tenant_fk" FOREIGN KEY ("service_id","organization_id") REFERENCES "public"."services"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "invoice_notifications" ADD CONSTRAINT "invoice_notifications_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "invoice_notifications" ADD CONSTRAINT "invoice_notifications_invoice_tenant_fk" FOREIGN KEY ("invoice_id","organization_id") REFERENCES "public"."studio_invoices"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "invoice_notifications" ADD CONSTRAINT "invoice_notifications_user_tenant_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "legal_customer_accounts" ADD CONSTRAINT "legal_customer_accounts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "legal_customer_accounts" ADD CONSTRAINT "legal_customer_accounts_customer_tenant_fk" FOREIGN KEY ("legal_customer_id","organization_id") REFERENCES "public"."legal_customers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "legal_customer_accounts" ADD CONSTRAINT "legal_customer_accounts_account_tenant_fk" FOREIGN KEY ("twilio_account_id","organization_id") REFERENCES "public"."twilio_accounts"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "legal_customer_accounts" ADD CONSTRAINT "legal_customer_accounts_verifier_tenant_fk" FOREIGN KEY ("verified_by_user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "legal_customers" ADD CONSTRAINT "legal_customers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "legal_documents" ADD CONSTRAINT "legal_documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meta_connection_candidates" ADD CONSTRAINT "meta_connection_candidates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meta_connection_candidates" ADD CONSTRAINT "meta_connection_candidates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meta_connection_candidates" ADD CONSTRAINT "meta_connection_candidates_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meta_connection_candidates" ADD CONSTRAINT "meta_connection_candidates_user_id_tenant_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meta_connection_candidates" ADD CONSTRAINT "meta_connection_candidates_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "owner_welcome_emails" ADD CONSTRAINT "owner_welcome_emails_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "owner_welcome_emails" ADD CONSTRAINT "owner_welcome_emails_owner_tenant_fk" FOREIGN KEY ("owner_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_refund_requested_by_user_id_users_id_fk" FOREIGN KEY ("refund_requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_confirmed_by_user_id_users_id_fk" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_square_connection_id_organization_id_square_payment_connections_id_organization_id_fk" FOREIGN KEY ("square_connection_id","organization_id") REFERENCES "public"."square_payment_connections"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_refund_user_tenant_fk" FOREIGN KEY ("refund_requested_by_user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_appointment_id_tenant_fk" FOREIGN KEY ("appointment_id","organization_id") REFERENCES "public"."appointments"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_confirmed_by_user_id_tenant_fk" FOREIGN KEY ("confirmed_by_user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_number_port_requests" ADD CONSTRAINT "phone_number_port_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_number_port_requests" ADD CONSTRAINT "phone_number_port_requests_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_number_port_requests" ADD CONSTRAINT "phone_number_port_requests_twilio_account_id_twilio_accounts_id_fk" FOREIGN KEY ("twilio_account_id") REFERENCES "public"."twilio_accounts"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_number_port_requests" ADD CONSTRAINT "phone_number_port_requests_messaging_service_id_twilio_messaging_services_id_fk" FOREIGN KEY ("messaging_service_id") REFERENCES "public"."twilio_messaging_services"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_number_port_requests" ADD CONSTRAINT "phone_number_port_requests_temporary_phone_number_id_phone_numbers_id_fk" FOREIGN KEY ("temporary_phone_number_id") REFERENCES "public"."phone_numbers"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_number_port_requests" ADD CONSTRAINT "phone_number_port_requests_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_number_port_requests" ADD CONSTRAINT "phone_number_port_requests_twilio_account_id_tenant_fk" FOREIGN KEY ("twilio_account_id","organization_id") REFERENCES "public"."twilio_accounts"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_number_port_requests" ADD CONSTRAINT "phone_number_port_requests_messaging_service_id_tenant_fk" FOREIGN KEY ("messaging_service_id","organization_id") REFERENCES "public"."twilio_messaging_services"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_number_port_requests" ADD CONSTRAINT "phone_number_port_requests_temporary_phone_number_id_tenant_fk" FOREIGN KEY ("temporary_phone_number_id","organization_id") REFERENCES "public"."phone_numbers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_numbers" ADD CONSTRAINT "phone_numbers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_numbers" ADD CONSTRAINT "phone_numbers_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_numbers" ADD CONSTRAINT "phone_numbers_twilio_account_id_twilio_accounts_id_fk" FOREIGN KEY ("twilio_account_id") REFERENCES "public"."twilio_accounts"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_numbers" ADD CONSTRAINT "phone_numbers_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "phone_numbers" ADD CONSTRAINT "phone_numbers_twilio_account_id_tenant_fk" FOREIGN KEY ("twilio_account_id","organization_id") REFERENCES "public"."twilio_accounts"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "request_attachments" ADD CONSTRAINT "request_attachments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "request_attachments" ADD CONSTRAINT "request_attachments_submission_tenant_fk" FOREIGN KEY ("submission_id","organization_id") REFERENCES "public"."request_submissions"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "request_forms" ADD CONSTRAINT "request_forms_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "request_forms" ADD CONSTRAINT "request_forms_artist_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "request_notifications" ADD CONSTRAINT "request_notifications_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "request_notifications" ADD CONSTRAINT "request_notifications_submission_tenant_fk" FOREIGN KEY ("submission_id","organization_id") REFERENCES "public"."request_submissions"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "request_notifications" ADD CONSTRAINT "request_notifications_user_tenant_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "request_submissions" ADD CONSTRAINT "request_submissions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "request_submissions" ADD CONSTRAINT "request_submissions_form_tenant_fk" FOREIGN KEY ("form_id","organization_id") REFERENCES "public"."request_forms"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "request_submissions" ADD CONSTRAINT "request_submissions_artist_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "retail_items" ADD CONSTRAINT "retail_items_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "retail_items" ADD CONSTRAINT "retail_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "retail_items" ADD CONSTRAINT "retail_items_artist_id_organization_id_artists_id_organization_id_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "scheduling_connections" ADD CONSTRAINT "scheduling_connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "scheduling_connections" ADD CONSTRAINT "scheduling_connections_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "scheduling_connections" ADD CONSTRAINT "scheduling_connections_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_provider_mappings" ADD CONSTRAINT "service_provider_mappings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_provider_mappings" ADD CONSTRAINT "service_provider_mappings_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_provider_mappings" ADD CONSTRAINT "service_provider_mappings_scheduling_connection_id_scheduling_connections_id_fk" FOREIGN KEY ("scheduling_connection_id") REFERENCES "public"."scheduling_connections"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_provider_mappings" ADD CONSTRAINT "service_provider_mappings_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_provider_mappings" ADD CONSTRAINT "service_provider_mappings_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_provider_mappings" ADD CONSTRAINT "service_provider_mappings_scheduling_connection_id_tenant_fk" FOREIGN KEY ("scheduling_connection_id","organization_id") REFERENCES "public"."scheduling_connections"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "service_provider_mappings" ADD CONSTRAINT "service_provider_mappings_service_id_tenant_fk" FOREIGN KEY ("service_id","organization_id") REFERENCES "public"."services"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sms_consent_evidence" ADD CONSTRAINT "sms_consent_evidence_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sms_consent_evidence" ADD CONSTRAINT "sms_consent_evidence_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sms_consent_evidence" ADD CONSTRAINT "sms_consent_evidence_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sms_consent_evidence" ADD CONSTRAINT "sms_consent_evidence_consent_form_id_artist_consent_forms_id_fk" FOREIGN KEY ("consent_form_id") REFERENCES "public"."artist_consent_forms"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sms_consent_evidence" ADD CONSTRAINT "sms_consent_evidence_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sms_consent_evidence" ADD CONSTRAINT "sms_consent_evidence_client_id_tenant_fk" FOREIGN KEY ("client_id","organization_id") REFERENCES "public"."clients"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sms_consent_evidence" ADD CONSTRAINT "sms_consent_evidence_consent_form_id_tenant_fk" FOREIGN KEY ("consent_form_id","organization_id") REFERENCES "public"."artist_consent_forms"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "square_catalog_connections" ADD CONSTRAINT "square_catalog_connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "square_catalog_connections" ADD CONSTRAINT "square_catalog_connections_artist_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "square_catalog_oauth_states" ADD CONSTRAINT "square_catalog_oauth_states_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "square_catalog_oauth_states" ADD CONSTRAINT "square_catalog_oauth_states_user_tenant_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "square_catalog_oauth_states" ADD CONSTRAINT "square_catalog_oauth_states_artist_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "square_payment_connections" ADD CONSTRAINT "square_payment_connections_artist_id_organization_id_artists_id_organization_id_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_artist_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_inviter_tenant_fk" FOREIGN KEY ("invited_by_user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_activation_events" ADD CONSTRAINT "studio_activation_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_activation_events" ADD CONSTRAINT "studio_activation_events_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_activation_events" ADD CONSTRAINT "studio_activation_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_activation_events" ADD CONSTRAINT "studio_activation_events_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_activation_events" ADD CONSTRAINT "studio_activation_events_user_id_tenant_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_activations" ADD CONSTRAINT "studio_activations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_activations" ADD CONSTRAINT "studio_activations_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_activations" ADD CONSTRAINT "studio_activations_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_aftercare" ADD CONSTRAINT "studio_aftercare_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_aftercare" ADD CONSTRAINT "studio_aftercare_tenant_location_fk" FOREIGN KEY ("location_id","organization_id") REFERENCES "public"."studio_locations"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_business_hours" ADD CONSTRAINT "studio_business_hours_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_business_hours" ADD CONSTRAINT "studio_business_hours_tenant_location_fk" FOREIGN KEY ("location_id","organization_id") REFERENCES "public"."studio_locations"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_email_verifications" ADD CONSTRAINT "studio_email_verifications_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_email_verifications" ADD CONSTRAINT "studio_email_verifications_owner_tenant_fk" FOREIGN KEY ("owner_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_faqs" ADD CONSTRAINT "studio_faqs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_faqs" ADD CONSTRAINT "studio_faqs_tenant_location_fk" FOREIGN KEY ("location_id","organization_id") REFERENCES "public"."studio_locations"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_invoices" ADD CONSTRAINT "studio_invoices_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_invoices" ADD CONSTRAINT "studio_invoices_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_invoices" ADD CONSTRAINT "studio_invoices_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_invoices" ADD CONSTRAINT "studio_invoices_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_invoices" ADD CONSTRAINT "studio_invoices_artist_id_organization_id_artists_id_organization_id_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_invoices" ADD CONSTRAINT "studio_invoices_client_id_organization_id_clients_id_organization_id_fk" FOREIGN KEY ("client_id","organization_id") REFERENCES "public"."clients"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_invoices" ADD CONSTRAINT "studio_invoices_square_connection_id_organization_id_artist_id_square_payment_connections_id_organization_id_artist_id_fk" FOREIGN KEY ("square_connection_id","organization_id","artist_id") REFERENCES "public"."square_payment_connections"("id","organization_id","artist_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_invoices" ADD CONSTRAINT "studio_invoices_refund_requested_by_user_id_organization_id_users_id_organization_id_fk" FOREIGN KEY ("refund_requested_by_user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_locations" ADD CONSTRAINT "studio_locations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_logo_assets" ADD CONSTRAINT "studio_logo_assets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "studio_payment_accounts" ADD CONSTRAINT "studio_payment_accounts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_account_creation_intents" ADD CONSTRAINT "twilio_account_creation_intents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_account_creation_intents" ADD CONSTRAINT "account_creation_customer_tenant_fk" FOREIGN KEY ("legal_customer_id","organization_id") REFERENCES "public"."legal_customers"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_account_creation_intents" ADD CONSTRAINT "account_creation_artist_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_account_creation_intents" ADD CONSTRAINT "account_creation_requester_tenant_fk" FOREIGN KEY ("requested_by_user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_account_creation_intents" ADD CONSTRAINT "account_creation_account_tenant_fk" FOREIGN KEY ("twilio_account_id","organization_id") REFERENCES "public"."twilio_accounts"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_accounts" ADD CONSTRAINT "twilio_accounts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_accounts" ADD CONSTRAINT "twilio_accounts_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_accounts" ADD CONSTRAINT "twilio_accounts_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_messaging_services" ADD CONSTRAINT "twilio_messaging_services_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_messaging_services" ADD CONSTRAINT "twilio_messaging_services_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_messaging_services" ADD CONSTRAINT "twilio_messaging_services_twilio_account_id_twilio_accounts_id_fk" FOREIGN KEY ("twilio_account_id") REFERENCES "public"."twilio_accounts"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_messaging_services" ADD CONSTRAINT "twilio_messaging_services_artist_id_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_messaging_services" ADD CONSTRAINT "twilio_messaging_services_twilio_account_id_tenant_fk" FOREIGN KEY ("twilio_account_id","organization_id") REFERENCES "public"."twilio_accounts"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_provision_operations" ADD CONSTRAINT "twilio_provision_operations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_provision_operations" ADD CONSTRAINT "twilio_provision_operations_artist_tenant_fk" FOREIGN KEY ("artist_id","organization_id") REFERENCES "public"."artists"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_provision_operations" ADD CONSTRAINT "twilio_provision_operations_account_tenant_fk" FOREIGN KEY ("twilio_account_id","organization_id") REFERENCES "public"."twilio_accounts"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "twilio_provision_operations" ADD CONSTRAINT "twilio_provision_operations_reviewer_tenant_fk" FOREIGN KEY ("reviewed_by_user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_identity_documents" ADD CONSTRAINT "waiver_identity_documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_identity_documents" ADD CONSTRAINT "waiver_identity_documents_assignment_tenant_fk" FOREIGN KEY ("assignment_id","organization_id") REFERENCES "public"."external_waiver_assignments"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_identity_documents" ADD CONSTRAINT "waiver_identity_documents_submission_tenant_fk" FOREIGN KEY ("submission_id","organization_id") REFERENCES "public"."waiver_submissions"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_provider_connections" ADD CONSTRAINT "waiver_provider_connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_submissions" ADD CONSTRAINT "waiver_submissions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_submissions" ADD CONSTRAINT "waiver_submissions_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_submissions" ADD CONSTRAINT "waiver_submissions_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_submissions" ADD CONSTRAINT "waiver_submissions_waiver_template_id_waiver_templates_id_fk" FOREIGN KEY ("waiver_template_id") REFERENCES "public"."waiver_templates"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_submissions" ADD CONSTRAINT "waiver_submissions_appointment_id_tenant_fk" FOREIGN KEY ("appointment_id","organization_id") REFERENCES "public"."appointments"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_submissions" ADD CONSTRAINT "waiver_submissions_client_id_tenant_fk" FOREIGN KEY ("client_id","organization_id") REFERENCES "public"."clients"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_submissions" ADD CONSTRAINT "waiver_submissions_waiver_template_id_tenant_fk" FOREIGN KEY ("waiver_template_id","organization_id") REFERENCES "public"."waiver_templates"("id","organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "waiver_templates" ADD CONSTRAINT "waiver_templates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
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
--> statement-breakpoint
CREATE FUNCTION protect_signed_consent_evidence() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Signed consent evidence is retained and cannot be changed or deleted'
    USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER waiver_submissions_retention
BEFORE UPDATE OR DELETE OR TRUNCATE ON waiver_submissions
FOR EACH STATEMENT EXECUTE FUNCTION protect_signed_consent_evidence();
--> statement-breakpoint
CREATE TRIGGER waiver_identity_documents_retention
BEFORE UPDATE OR DELETE OR TRUNCATE ON waiver_identity_documents
FOR EACH STATEMENT EXECUTE FUNCTION protect_signed_consent_evidence();
--> statement-breakpoint
CREATE FUNCTION protect_signed_consent_template() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.name, NEW.body, NEW.version, NEW.organization_id, NEW.id)
       IS DISTINCT FROM (OLD.name, OLD.body, OLD.version, OLD.organization_id, OLD.id)
     AND EXISTS (SELECT 1 FROM waiver_submissions
                 WHERE waiver_template_id = OLD.id AND organization_id = OLD.organization_id) THEN
    RAISE EXCEPTION 'A template referenced by signed consent evidence cannot be changed'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER signed_consent_template_retention
BEFORE UPDATE ON waiver_templates
FOR EACH ROW EXECUTE FUNCTION protect_signed_consent_template();
--> statement-breakpoint
CREATE FUNCTION protect_studio_logo_evidence() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR
     (NEW.id, NEW.organization_id, NEW.content_type, NEW.byte_length, NEW.sha256, NEW.data, NEW.created_at)
       IS DISTINCT FROM (OLD.id, OLD.organization_id, OLD.content_type, OLD.byte_length, OLD.sha256, OLD.data, OLD.created_at) THEN
    RAISE EXCEPTION 'Studio logo assets are retained for signed consent evidence'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER studio_logo_evidence_retention
BEFORE UPDATE OR DELETE ON studio_logo_assets
FOR EACH ROW EXECUTE FUNCTION protect_studio_logo_evidence();
--> statement-breakpoint
CREATE TRIGGER studio_logo_truncate_retention
BEFORE TRUNCATE ON studio_logo_assets
FOR EACH STATEMENT EXECUTE FUNCTION protect_signed_consent_evidence();
--> statement-breakpoint
-- No legacy assignments are backfilled: their issuance content is not known.
-- Published versions and their backing templates remain immutable.
CREATE FUNCTION protect_published_consent_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Published consent versions cannot be changed or deleted' USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER consent_version_retention BEFORE UPDATE OR DELETE OR TRUNCATE ON consent_form_versions
FOR EACH STATEMENT EXECUTE FUNCTION protect_published_consent_version();
--> statement-breakpoint
CREATE FUNCTION protect_published_consent_template() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM consent_form_versions WHERE template_id=OLD.id AND organization_id=OLD.organization_id) THEN
  RAISE EXCEPTION 'Published consent templates cannot be changed or deleted' USING ERRCODE = '23514';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER published_consent_template_retention BEFORE UPDATE OR DELETE ON waiver_templates
FOR EACH ROW EXECUTE FUNCTION protect_published_consent_template();
--> statement-breakpoint
CREATE FUNCTION protect_consent_assignment_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.native_version_id IS NOT NULL AND
  (NEW.native_version_id,NEW.waiver_form_id,NEW.organization_id,NEW.appointment_id,NEW.client_id)
  IS DISTINCT FROM (OLD.native_version_id,OLD.waiver_form_id,OLD.organization_id,OLD.appointment_id,OLD.client_id) THEN
  RAISE EXCEPTION 'Issued consent version and recipient cannot be changed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER consent_assignment_version_retention BEFORE UPDATE ON external_waiver_assignments
FOR EACH ROW EXECUTE FUNCTION protect_consent_assignment_version();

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

-- Store design drafts separately; existing public websites remain unchanged.
CREATE TABLE studio_website_designs (
 organization_id uuid PRIMARY KEY REFERENCES organizations(id),
 draft jsonb,
 published jsonb,
 version integer NOT NULL DEFAULT 0 CHECK (version>=0),
 published_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);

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
  CHECK (status IN ('QUEUED', 'PROCESSING', 'NUMBER_ASSIGNED', 'PENDING_REVIEW', 'APPROVED', 'ACTION_REQUIRED'))
);
CREATE INDEX studio_sms_setups_due_idx ON studio_sms_setups(next_check_at)
  WHERE status IN ('QUEUED', 'PENDING_REVIEW');
