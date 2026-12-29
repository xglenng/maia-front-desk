import {
  pgTable, uuid, text, timestamp, boolean, integer, date, jsonb, bigint, index, uniqueIndex, foreignKey, check, customType
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const organizations = pgTable("organizations", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  timezone: text("timezone").notNull().default("America/Denver"),
  publicName: text("public_name"),
  publicPhone: text("public_phone"),
  publicEmail: text("public_email"),
  website: text("website"),
  welcomePending: boolean("welcome_pending").notNull().default(false),
  signupSource: text("signup_source"),
  signupSourceDetail: text("signup_source_detail"),
  industries: jsonb("industries").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  staffTerm: text("staff_term").notNull().default("artist"),
  consentFormsEnabled: boolean("consent_forms_enabled").notNull().default(true),
  requestFormsEnabled: boolean("request_forms_enabled").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id),
  email: text("email").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull().default("OWNER"),
  createdAt: timestamp("created_at").defaultNow().notNull()
}, table => ({
  platformAccountScope: check('users_platform_account_scope', sql`(${table.role} = 'PLATFORM_ADMIN' AND ${table.organizationId} IS NULL) OR (${table.role} <> 'PLATFORM_ADMIN' AND ${table.organizationId} IS NOT NULL)`),
  tenantIdentityUnique: uniqueIndex("users_id_organization_uidx").on(table.id, table.organizationId),
  normalizedEmailUnique: uniqueIndex("users_normalized_email_uidx").on(sql`lower(btrim(${table.email}))`),
}));

// Only new self-service studios receive a row; existing studios retain access.
export const studioEmailVerifications = pgTable('studio_email_verifications', {
  organizationId: uuid('organization_id').primaryKey().references(() => organizations.id),
  ownerId: uuid('owner_id').notNull(),
  email: text('email').notNull(),
  tokenHash: text('token_hash').unique(),
  expiresAt: timestamp('expires_at', {withTimezone:true}),
  verifiedAt: timestamp('verified_at', {withTimezone:true}),
  lastRequestedAt: timestamp('last_requested_at', {withTimezone:true}),
  createdAt: timestamp('created_at', {withTimezone:true}).notNull().defaultNow(),
}, table => ({
  ownerTenant: foreignKey({name:'studio_email_verifications_owner_tenant_fk',columns:[table.ownerId,table.organizationId],foreignColumns:[users.id,users.organizationId]}),
  tokenCheck: check('studio_email_verifications_token_check',sql`(${table.tokenHash} IS NULL AND ${table.expiresAt} IS NULL) OR (${table.tokenHash} ~ '^[a-f0-9]{64}$' AND ${table.expiresAt} IS NOT NULL)`),
}));

export const studioTrials=pgTable('studio_trials',{
 organizationId:uuid('organization_id').primaryKey().references(()=>organizations.id),ownerId:uuid('owner_id').notNull(),
 planId:text('plan_id').notNull(),aiAddon:boolean('ai_addon').notNull().default(false),
 startedAt:timestamp('started_at',{withTimezone:true}),expiresAt:timestamp('expires_at',{withTimezone:true}),checkoutStartedAt:timestamp('checkout_started_at',{withTimezone:true}),createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
},t=>({ownerTenant:foreignKey({name:'studio_trials_owner_tenant_fk',columns:[t.ownerId,t.organizationId],foreignColumns:[users.id,users.organizationId]}),plan:check('studio_trials_plan_id_check',sql`${t.planId} IN ('starter','professional','premium')`),dates:check('studio_trials_dates_check',sql`(${t.startedAt} IS NULL AND ${t.expiresAt} IS NULL) OR (${t.startedAt} IS NOT NULL AND ${t.expiresAt} IS NOT NULL AND ${t.expiresAt}=${t.startedAt}+interval '30 days')`),addon:check('studio_trials_addon_check',sql`${t.planId}<>'premium' OR ${t.aiAddon}=false`)}));
export const studioPilotPasses=pgTable('studio_pilot_passes',{
 id:uuid('id').defaultRandom().primaryKey(),organizationId:uuid('organization_id').notNull().references(()=>organizations.id),codeHash:text('code_hash').notNull().unique(),planId:text('plan_id').notNull(),aiAddon:boolean('ai_addon').notNull().default(false),expiresAt:timestamp('expires_at',{withTimezone:true}).notNull(),createdBy:uuid('created_by').notNull().references(()=>users.id),createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),redeemedBy:uuid('redeemed_by'),redeemedAt:timestamp('redeemed_at',{withTimezone:true}),revokedAt:timestamp('revoked_at',{withTimezone:true}),
},t=>({studio:index('studio_pilot_passes_studio_idx').on(t.organizationId),redeemerTenant:foreignKey({name:'studio_pilot_redeemer_tenant_fk',columns:[t.redeemedBy,t.organizationId],foreignColumns:[users.id,users.organizationId]}),plan:check('studio_pilot_passes_plan_id_check',sql`${t.planId} IN ('starter','professional','premium')`),hash:check('studio_pilot_passes_code_hash_check',sql`${t.codeHash} ~ '^[a-f0-9]{64}$'`),dates:check('studio_pilot_dates_check',sql`${t.expiresAt}>${t.createdAt} AND ${t.expiresAt}<=${t.createdAt}+interval '180 days'`),redemption:check('studio_pilot_redemption_check',sql`(${t.redeemedBy} IS NULL)=(${t.redeemedAt} IS NULL)`),addon:check('studio_pilot_addon_check',sql`${t.planId}<>'premium' OR ${t.aiAddon}=false`)}));

export const authCredentials = pgTable('auth_credentials', {
  userId: uuid('user_id').primaryKey().references(()=>users.id,{onDelete:'cascade'}),
  passwordHash: text('password_hash').notNull(), active: boolean('active').notNull().default(true)
});
export const ownerWelcomeEmails = pgTable('owner_welcome_emails', {
  organizationId: uuid('organization_id').primaryKey().references(() => organizations.id),
  ownerId: uuid('owner_id').notNull(),
  status: text('status').notNull().default('PENDING'),
  runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
  attemptCount: integer('attempt_count').notNull().default(0),
  lockToken: uuid('lock_token'),
  lockExpiresAt: timestamp('lock_expires_at', { withTimezone: true }),
  firstSendAt: timestamp('first_send_at', { withTimezone: true }),
  emailPayload: jsonb('email_payload'),
  lastErrorCode: text('last_error_code'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  ownerTenant: foreignKey({ name: 'owner_welcome_emails_owner_tenant_fk', columns: [table.ownerId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
  due: index('owner_welcome_emails_due_idx').on(table.status, table.runAt),
  statusCheck: check('owner_welcome_emails_status_check', sql`${table.status} IN ('PENDING','PROCESSING','RETRY','SENT','FAILED','DELIVERY_UNKNOWN')`),
  attemptCheck: check('owner_welcome_emails_attempt_check', sql`${table.attemptCount} >= 0`),
}));
export const authSessions = pgTable('auth_sessions', {
  tokenHash:text('token_hash').primaryKey(),userId:uuid('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),
  expiresAt:timestamp('expires_at',{withTimezone:true}).notNull()
}, table => ({
  tokenUserUnique: uniqueIndex('auth_sessions_token_user_uidx').on(table.tokenHash, table.userId)
}));
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });
export const authPasskeys = pgTable('auth_passkeys', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  credentialId: text('credential_id').notNull().unique(),
  publicKey: bytea('public_key').notNull(),
  counter: bigint('counter', { mode: 'number' }).notNull(),
  deviceType: text('device_type').notNull(),
  backedUp: boolean('backed_up').notNull(),
  transports: jsonb('transports').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true })
}, table => ({
  userIndex: index('auth_passkeys_user_idx').on(table.userId),
  counterCheck: check('auth_passkeys_counter_check', sql`${table.counter} >= 0`),
  deviceTypeCheck: check('auth_passkeys_device_type_check', sql`${table.deviceType} IN ('singleDevice','multiDevice')`)
}));
export const authPasskeyChallenges = pgTable('auth_passkey_challenges', {
  browserHash: text('browser_hash').primaryKey(),
  operation: text('operation').notNull(),
  challenge: text('challenge').notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  sessionHash: text('session_hash'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
}, table => ({
  expiryIndex: index('auth_passkey_challenges_expiry_idx').on(table.expiresAt),
  sessionOwner: foreignKey({ name: 'auth_passkey_challenges_session_owner_fk', columns: [table.sessionHash, table.userId], foreignColumns: [authSessions.tokenHash, authSessions.userId] }).onDelete('cascade'),
  operationCheck: check('auth_passkey_challenges_operation_check', sql`(${table.operation} = 'registration' AND ${table.userId} IS NOT NULL AND ${table.sessionHash} IS NOT NULL) OR (${table.operation} = 'authentication' AND ${table.userId} IS NULL AND ${table.sessionHash} IS NULL)`)
}));
export const authPasswordResets = pgTable('auth_password_resets', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
});
export const authLoginAttempts=pgTable('auth_login_attempts',{
  key:text('key').primaryKey(),attempts:integer('attempts').notNull().default(0),resetAt:timestamp('reset_at',{withTimezone:true}).notNull()
});

export const artists = pgTable("artists", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  userId: uuid("user_id").references(() => users.id),
  displayName: text("display_name").notNull(),
  bio: text("bio"),
  calendarColor: text("calendar_color"),
  deactivatedAt: timestamp("deactivated_at", {withTimezone:true}),
  bookingEnabled: boolean("booking_enabled").default(true).notNull(),
  requiresSupervisorApproval: boolean("requires_supervisor_approval").default(false).notNull(),
  minimumPriceCents: integer("minimum_price_cents").default(15000).notNull(),
  hourlyRateCents: integer("hourly_rate_cents").default(20000).notNull(),
  aiMode: text("ai_mode").default("ASSISTED").notNull(),
  responseLength: text("response_length").$type<"SHORT" | "STANDARD" | "DETAILED">().default("SHORT").notNull(),
  receptionistEnabled: boolean("receptionist_enabled").default(true).notNull(),
  receptionistTone: text("receptionist_tone").$type<"WARM" | "PROFESSIONAL" | "FRIENDLY">().default("WARM").notNull(),
  receptionistGreeting: text("receptionist_greeting"),
  receptionistInstructions: text("receptionist_instructions"),
  smsResponseDelaySeconds: integer("sms_response_delay_seconds").default(0).notNull(),
  metaResponseDelaySeconds: integer("meta_response_delay_seconds").default(0).notNull(),
  webResponseDelaySeconds: integer("web_response_delay_seconds").default(0).notNull(),
  venmoEnabled: boolean("venmo_enabled").default(false).notNull(),
  venmoUsername: text("venmo_username"),
  venmoPaymentUrl: text("venmo_payment_url"),
  venmoPaymentInstructions: text("venmo_payment_instructions"),
  appointmentReminderEnabled: boolean("appointment_reminder_enabled").default(false).notNull(),
  appointmentReminderMinutes: integer("appointment_reminder_minutes").default(1440).notNull(),
  appointmentReminderShortNoticeMode: text("appointment_reminder_short_notice_mode").default("SKIP").notNull(),
  appointmentWaiverSendEnabled: boolean("appointment_waiver_send_enabled").default(false).notNull(),
  appointmentWaiverSendMinutes: integer("appointment_waiver_send_minutes").default(60).notNull(),
  aftercareFollowupEnabled: boolean("aftercare_followup_enabled").default(false).notNull(),
  aftercareFollowupHours: integer("aftercare_followup_hours").default(24).notNull(),
  reviewFollowupEnabled: boolean("review_followup_enabled").default(false).notNull(),
  reviewFollowupHours: integer("review_followup_hours").default(24).notNull(),
  googleReviewUrl: text("google_review_url"),
  reviewFollowupMessage: text("review_followup_message")
}, table => ({
  tenantIdentityUnique: uniqueIndex("artists_id_organization_uidx").on(table.id, table.organizationId),
  tenantUserIdReference: foreignKey({ name: "artists_user_id_tenant_fk", columns: [table.userId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
  calendarColorCheck: check("artists_calendar_color_check", sql`${table.calendarColor} IS NULL OR ${table.calendarColor} IN ('#006AFF','#008A42','#C66B00','#8053C4','#C73564','#007F86','#B83C30','#596579')`),
  receptionistToneCheck: check("artists_receptionist_tone_check", sql`${table.receptionistTone} IN ('WARM', 'PROFESSIONAL', 'FRIENDLY')`),
  smsDelayCheck: check("artists_sms_response_delay_check", sql`${table.smsResponseDelaySeconds} IN (0, 60, 120, 300)`),
  metaDelayCheck: check("artists_meta_response_delay_check", sql`${table.metaResponseDelaySeconds} IN (0, 60, 120, 300)`),
  webDelayCheck: check("artists_web_response_delay_check", sql`${table.webResponseDelaySeconds} = 0`),
  reminderMinutesCheck: check("artists_appointment_reminder_minutes_check", sql`${table.appointmentReminderMinutes} IN (120, 360, 720, 1440, 2880)`),
  reminderShortNoticeCheck: check("artists_appointment_reminder_short_notice_check", sql`${table.appointmentReminderShortNoticeMode} IN ('SKIP', 'SEND_AFTER_DELAY')`),
  waiverSendMinutesCheck: check("artists_appointment_waiver_send_minutes_check", sql`${table.appointmentWaiverSendMinutes} IN (60, 120, 240, 360, 720)`),
  aftercareHoursCheck: check("artists_aftercare_followup_hours_check", sql`${table.aftercareFollowupHours} IN (12, 24, 48, 72)`),
  reviewHoursCheck: check("artists_review_followup_hours_check", sql`${table.reviewFollowupHours} IN (2, 24, 48, 72, 168)`),
}));

export const staffInvitations = pgTable('staff_invitations', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  artistId: uuid('artist_id').notNull(),
  invitedByUserId: uuid('invited_by_user_id').notNull(),
  email: text('email').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, table => ({
  artistIndex: index('staff_invitations_artist_idx').on(table.organizationId, table.artistId),
  artistTenant: foreignKey({ name: 'staff_invitations_artist_tenant_fk', columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  inviterTenant: foreignKey({ name: 'staff_invitations_inviter_tenant_fk', columns: [table.invitedByUserId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
}));

export const authOauthStates=pgTable('auth_oauth_states',{
  tokenHash:text('token_hash').primaryKey(),userId:uuid('user_id').notNull().references(()=>users.id),
  organizationId:uuid('organization_id').notNull().references(()=>organizations.id),artistId:uuid('artist_id').notNull().references(()=>artists.id),
  expiresAt:timestamp('expires_at',{withTimezone:true}).notNull()
}, table => ({
  tenantUserIdReference: foreignKey({ name: "auth_oauth_states_user_id_tenant_fk", columns: [table.userId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
  tenantArtistIdReference: foreignKey({ name: "auth_oauth_states_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
}));

export const clients = pgTable("clients", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name"),
  email: text("email"),
  phone: text("phone"),
  dateOfBirth: date("date_of_birth"),
  notes: text("notes"),
  smsOptIn: boolean("sms_opt_in").default(false).notNull(),
  smsConsentStatus: text("sms_consent_status").default("NOT_REQUESTED").notNull(),
  smsConsentCapturedAt: timestamp("sms_consent_captured_at", { withTimezone: true }),
  marketingOptIn: boolean("marketing_opt_in").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  providerCustomerId: text("provider_customer_id"),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("clients_id_organization_uidx").on(table.id, table.organizationId),
}));

// Explicit ownership for manually added clients without appointment/message history.
export const artistClients = pgTable('artist_clients', {
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  artistId: uuid('artist_id').notNull(),
  clientId: uuid('client_id').notNull(),
  createdAt: timestamp('created_at', {withTimezone:true}).notNull().defaultNow(),
}, table => ({
  artistClientUnique: uniqueIndex('artist_clients_artist_client_uidx').on(table.artistId, table.clientId),
  tenantArtistReference: foreignKey({name:'artist_clients_artist_tenant_fk',columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),
  tenantClientReference: foreignKey({name:'artist_clients_client_tenant_fk',columns:[table.clientId,table.organizationId],foreignColumns:[clients.id,clients.organizationId]}),
}));

// One public SMS-consent surface per artist. Hosted forms are rendered by this
// application; external forms must be explicitly attested by the studio owner.
export const artistConsentForms = pgTable("artist_consent_forms", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull().unique(),
  mode: text("mode").default("HOSTED").notNull(),
  slug: text("slug").notNull().unique(),
  externalUrl: text("external_url"),
  externalVerifiedAt: timestamp("external_verified_at", { withTimezone: true }),
  publicCallToActionUrl: text("public_call_to_action_url"),
  inboundFlowVerifiedAt: timestamp("inbound_flow_verified_at", { withTimezone: true }),
  confirmationText: text("confirmation_text"),
  externalIngestTokenHash: text("external_ingest_token_hash"),
  disclosureText: text("disclosure_text").notNull(),
  disclosureVersion: integer("disclosure_version").default(1).notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("artist_consent_forms_id_organization_uidx").on(table.id, table.organizationId),
  tenantArtistIdReference: foreignKey({ name: "artist_consent_forms_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
}));

// Immutable evidence for both affirmative consent and unchecked submissions.
// Keeping the exact disclosure and legal-page versions makes later audits
// independent from whatever wording is currently published.
export const smsConsentEvidence = pgTable("sms_consent_evidence", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  clientId: uuid("client_id").references(() => clients.id).notNull(),
  consentFormId: uuid("consent_form_id").references(() => artistConsentForms.id).notNull(),
  phone: text("phone").notNull(),
  consented: boolean("consented").notNull(),
  source: text("source").notNull(),
  sourceUrl: text("source_url").notNull(),
  disclosureText: text("disclosure_text").notNull(),
  disclosureVersion: integer("disclosure_version").notNull(),
  privacyPolicyUrl: text("privacy_policy_url").notNull(),
  termsUrl: text("terms_url").notNull(),
  privacyDocumentVersion: integer("privacy_document_version"),
  termsDocumentVersion: integer("terms_document_version"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  externalSubmissionId: text("external_submission_id"),
  metadata: jsonb("metadata"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantArtistIdReference: foreignKey({ name: "sms_consent_evidence_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantClientIdReference: foreignKey({ name: "sms_consent_evidence_client_id_tenant_fk", columns: [table.clientId, table.organizationId], foreignColumns: [clients.id, clients.organizationId] }),
  tenantConsentFormIdReference: foreignKey({ name: "sms_consent_evidence_consent_form_id_tenant_fk", columns: [table.consentFormId, table.organizationId], foreignColumns: [artistConsentForms.id, artistConsentForms.organizationId] }),
}));

export const services = pgTable("services", {
  id: uuid("id").defaultRandom().primaryKey(),

  organizationId: uuid("organization_id")
    .references(() => organizations.id)
    .notNull(),

  artistId: uuid("artist_id")
    .references(() => artists.id)
    .notNull(),

  serviceType: text("service_type").notNull(),
  category: text("category"),

  name: text("name").notNull(),
  description: text("description"),

  durationMinutes: integer("duration_minutes").notNull(),

  pricingType: text("pricing_type").notNull(),
  basePriceCents: integer("base_price_cents"),
  hourlyRateCents: integer("hourly_rate_cents"),
  startingAt: boolean("starting_at").default(false).notNull(),

  // Deposit policy is authoritative server-side configuration.
  // NONE = no deposit, FIXED = depositAmountCents,
  // PERCENT = depositPercent of the configured service price.
  depositType: text("deposit_type").default("NONE").notNull(),
  depositAmountCents: integer("deposit_amount_cents"),
  depositPercent: integer("deposit_percent"),
  paymentProvider: text("payment_provider").default("SQUARE").notNull(),

  requiresConsultation: boolean("requires_consultation")
    .default(false)
    .notNull(),

  requiresArtistApproval: boolean("requires_artist_approval")
    .default(false)
    .notNull(),

  active: boolean("active").default(true).notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("services_id_organization_uidx").on(table.id, table.organizationId),
  tenantArtistIdReference: foreignKey({ name: "services_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
}));

export const bookingInquiries = pgTable("booking_inquiries", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  clientId: uuid("client_id").references(() => clients.id).notNull(),
  consentFormId: uuid("consent_form_id").references(() => artistConsentForms.id).notNull(),
  serviceId: uuid("service_id").references(() => services.id),
  inquiry: text("inquiry").notNull(),
  referenceImageUrl: text("reference_image_url"),
  status: text("status").default("NEW").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantArtistIdReference: foreignKey({ name: "booking_inquiries_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantClientIdReference: foreignKey({ name: "booking_inquiries_client_id_tenant_fk", columns: [table.clientId, table.organizationId], foreignColumns: [clients.id, clients.organizationId] }),
  tenantConsentFormIdReference: foreignKey({ name: "booking_inquiries_consent_form_id_tenant_fk", columns: [table.consentFormId, table.organizationId], foreignColumns: [artistConsentForms.id, artistConsentForms.organizationId] }),
  tenantServiceIdReference: foreignKey({ name: "booking_inquiries_service_id_tenant_fk", columns: [table.serviceId, table.organizationId], foreignColumns: [services.id, services.organizationId] }),
}));


export const availabilityRules = pgTable("availability_rules", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  dayOfWeek: integer("day_of_week").notNull(),
  startMinute: integer("start_minute").notNull(),
  endMinute: integer("end_minute").notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantArtistIdReference: foreignKey({ name: "availability_rules_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
}));

export const studioLocations = pgTable("studio_locations", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  name: text("name").notNull(),
  addressLine1: text("address_line_1"),
  addressLine2: text("address_line_2"),
  city: text("city"),
  region: text("region"),
  postalCode: text("postal_code"),
  country: text("country"),
  phone: text("phone"),
  email: text("email"),
  timezone: text("timezone").notNull(),
  businessHoursConfigured: boolean("business_hours_configured").default(false).notNull(),
  isPrimary: boolean("is_primary").default(false).notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => ({
  idOrganizationIndex: uniqueIndex("studio_locations_id_organization_idx").on(table.id, table.organizationId),
  organizationIndex: index("studio_locations_organization_idx").on(table.organizationId),
  primaryOrganizationIndex: uniqueIndex("studio_locations_one_primary_per_org_idx").on(table.organizationId).where(sql`${table.isPrimary} = true`),
}));

export const studioBusinessHours = pgTable("studio_business_hours", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  locationId: uuid("location_id").notNull(),
  dayOfWeek: integer("day_of_week").notNull(),
  startMinute: integer("start_minute").notNull(),
  endMinute: integer("end_minute").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => ({
  locationDayIndex: index("studio_business_hours_location_day_idx").on(table.organizationId, table.locationId, table.dayOfWeek),
  tenantLocationReference: foreignKey({ name: "studio_business_hours_tenant_location_fk", columns: [table.locationId, table.organizationId], foreignColumns: [studioLocations.id, studioLocations.organizationId] }).onDelete("cascade"),
  validWeekday: check("studio_business_hours_weekday_check", sql`${table.dayOfWeek} BETWEEN 0 AND 6`),
  validStart: check("studio_business_hours_start_check", sql`${table.startMinute} BETWEEN 0 AND 1439`),
  validEnd: check("studio_business_hours_end_check", sql`${table.endMinute} BETWEEN 1 AND 1440`),
  validRange: check("studio_business_hours_valid_range_check", sql`${table.startMinute} < ${table.endMinute}`),
}));

export const businessRules = pgTable("business_rules", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  category: text("category").notNull(),
  rule: text("rule").notNull(),
  visibility: text("visibility").$type<"CLIENT_VISIBLE" | "AI_INTERNAL">().default("AI_INTERNAL").notNull(),
  priority: integer("priority").default(100).notNull(),
  active: boolean("active").default(true).notNull()
}, table => ({
  tenantArtistIdReference: foreignKey({ name: "business_rules_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  visibilityCheck: check("business_rules_visibility_check", sql`${table.visibility} IN ('CLIENT_VISIBLE', 'AI_INTERNAL')`),
}));

export const studioFaqs = pgTable("studio_faqs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  locationId: uuid("location_id"),
  category: text("category"),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  active: boolean("active").default(true).notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => ({
  organizationIndex: index("studio_faqs_organization_idx").on(table.organizationId, table.active, table.sortOrder),
  tenantLocationReference: foreignKey({ name: "studio_faqs_tenant_location_fk", columns: [table.locationId, table.organizationId], foreignColumns: [studioLocations.id, studioLocations.organizationId] }).onDelete("cascade"),
}));

export const studioAftercare = pgTable("studio_aftercare", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  locationId: uuid("location_id"),
  serviceType: text("service_type"),
  category: text("category"),
  title: text("title").notNull(),
  instructions: text("instructions").notNull(),
  active: boolean("active").default(true).notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, table => ({
  organizationIndex: index("studio_aftercare_organization_idx").on(table.organizationId, table.active, table.sortOrder),
  tenantLocationReference: foreignKey({ name: "studio_aftercare_tenant_location_fk", columns: [table.locationId, table.organizationId], foreignColumns: [studioLocations.id, studioLocations.organizationId] }).onDelete("cascade"),
}));

export const channelConnections = pgTable("channel_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  provider: text("provider").notNull(),
  externalAccountId: text("external_account_id").notNull(),
  displayName: text("display_name").notNull(),
  accessTokenEncrypted: text("access_token_encrypted"),
  metadata: jsonb("metadata"),
  status: text("status").default("ACTIVE").notNull(),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  lastWebhookAt: timestamp("last_webhook_at", { withTimezone: true }),
  lastError: text("last_error"),
  connectedAt: timestamp("connected_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("channel_connections_id_organization_uidx").on(table.id, table.organizationId),
  tenantArtistIdReference: foreignKey({ name: "channel_connections_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  routingOwnerUnique: uniqueIndex("channel_connections_provider_account_uidx").on(table.provider, table.externalAccountId),
}));

export const metaConnectionCandidates = pgTable("meta_connection_candidates", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }).notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  artistId: uuid("artist_id").references(() => artists.id, { onDelete: "cascade" }).notNull(),
  payloadEncrypted: text("payload_encrypted").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantUserIdReference: foreignKey({ name: "meta_connection_candidates_user_id_tenant_fk", columns: [table.userId, table.organizationId], foreignColumns: [users.id, users.organizationId] }).onDelete("cascade"),
  tenantArtistIdReference: foreignKey({ name: "meta_connection_candidates_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }).onDelete("cascade"),
}));

export const clientChannelIdentities = pgTable("client_channel_identities", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  clientId: uuid("client_id").references(() => clients.id).notNull(),
  connectionId: uuid("connection_id").references(() => channelConnections.id, { onDelete: "cascade" }).notNull(),
  provider: text("provider").notNull(),
  externalUserId: text("external_user_id").notNull(),
  username: text("username"),
  profileName: text("profile_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantClientIdReference: foreignKey({ name: "client_channel_identities_client_id_tenant_fk", columns: [table.clientId, table.organizationId], foreignColumns: [clients.id, clients.organizationId] }),
  tenantConnectionIdReference: foreignKey({ name: "client_channel_identities_connection_id_tenant_fk", columns: [table.connectionId, table.organizationId], foreignColumns: [channelConnections.id, channelConnections.organizationId] }).onDelete("cascade"),
}));

export const appointments = pgTable("appointments", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  clientId: uuid("client_id").references(() => clients.id).notNull(),
  locationId: uuid("location_id"),
  conversationId: uuid("conversation_id"),
  serviceId: uuid("service_id").references(() => services.id),
  startsAt: timestamp("starts_at").notNull(),
  endsAt: timestamp("ends_at").notNull(),
  status: text("status").default("TENTATIVE").notNull(),
  priceCents: integer("price_cents"),
  depositCents: integer("deposit_cents"),
  depositStatus: text("deposit_status").default("PENDING").notNull(),
  paymentProvider: text("payment_provider"),
  holdExpiresAt: timestamp("hold_expires_at"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  scheduleRevision: integer("schedule_revision").default(0).notNull(),
  calendarEventId: text("calendar_event_id"),
  schedulingProvider: text("scheduling_provider"),
  providerBookingId: text("provider_booking_id"),
  notes: text("notes"),
  isWalkIn: boolean("is_walk_in").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("appointments_id_organization_uidx").on(table.id, table.organizationId),
  scheduleRevisionCheck: check("appointments_schedule_revision_check", sql`${table.scheduleRevision} >= 0`),
  tenantArtistIdReference: foreignKey({ name: "appointments_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantClientIdReference: foreignKey({ name: "appointments_client_id_tenant_fk", columns: [table.clientId, table.organizationId], foreignColumns: [clients.id, clients.organizationId] }),
  tenantServiceIdReference: foreignKey({ name: "appointments_service_id_tenant_fk", columns: [table.serviceId, table.organizationId], foreignColumns: [services.id, services.organizationId] }),
  tenantLocationIdReference: foreignKey({ name: "appointments_location_id_tenant_fk", columns: [table.locationId, table.organizationId], foreignColumns: [studioLocations.id, studioLocations.organizationId] }).onDelete("set null"),
}));

export const conversations = pgTable("conversations", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  clientId: uuid("client_id").references(() => clients.id).notNull(),
  channelConnectionId: uuid("channel_connection_id").references(() => channelConnections.id),
  externalParticipantId: text("external_participant_id"),
  channel: text("channel").notNull(),
  status: text("status").default("OPEN").notNull(),
  aiEnabled: boolean("ai_enabled").default(true).notNull(),
  aiReplyMode: text("ai_reply_mode"),
  unreadCount: integer("unread_count").default(0).notNull(),
  inboundVersion: integer("inbound_version").default(0).notNull(),
  lastInboundAt: timestamp("last_inbound_at", { withTimezone: true }),
  lastReadAt: timestamp("last_read_at", { withTimezone: true }),
  humanTakeoverAt: timestamp("human_takeover_at", { withTimezone: true }),
  humanTakeoverByUserId: uuid("human_takeover_by_user_id").references(() => users.id),
  lastMessageAt: timestamp("last_message_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  replyModeCheck: check("conversations_ai_reply_mode_check", sql`${table.aiReplyMode} IS NULL OR ${table.aiReplyMode} IN ('DRAFT', 'ASSISTED')`),
  tenantIdentityUnique: uniqueIndex("conversations_id_organization_uidx").on(table.id, table.organizationId),
  tenantArtistIdReference: foreignKey({ name: "conversations_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantClientIdReference: foreignKey({ name: "conversations_client_id_tenant_fk", columns: [table.clientId, table.organizationId], foreignColumns: [clients.id, clients.organizationId] }),
  tenantChannelConnectionIdReference: foreignKey({ name: "conversations_channel_connection_id_tenant_fk", columns: [table.channelConnectionId, table.organizationId], foreignColumns: [channelConnections.id, channelConnections.organizationId] }),
  tenantHumanTakeoverByUserIdReference: foreignKey({ name: "conversations_human_takeover_by_user_id_tenant_fk", columns: [table.humanTakeoverByUserId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
}));

export const messages = pgTable("messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  conversationId: uuid("conversation_id").references(() => conversations.id).notNull(),
  senderType: text("sender_type").notNull(),
  role: text("role").notNull(),
  content: text("content").notNull(),
  externalMessageId: text("external_message_id"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});

export const conversationEvents = pgTable("conversation_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "cascade" }).notNull(),
  userId: uuid("user_id").references(() => users.id),
  action: text("action").notNull(),
  fromMode: text("from_mode"),
  toMode: text("to_mode"),
  details: jsonb("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantConversationIdReference: foreignKey({ name: "conversation_events_conversation_id_tenant_fk", columns: [table.conversationId, table.organizationId], foreignColumns: [conversations.id, conversations.organizationId] }).onDelete("cascade"),
  tenantUserIdReference: foreignKey({ name: "conversation_events_user_id_tenant_fk", columns: [table.userId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
}));

export const agentRuns = pgTable("agent_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  conversationId: uuid("conversation_id").references(() => conversations.id).notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  latencyMs: integer("latency_ms"),
  success: boolean("success").default(true).notNull(),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});

export const calendarConnections = pgTable("calendar_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  provider: text("provider").notNull().default("google"),
  calendarId: text("calendar_id"),
  accessTokenEncrypted: text("access_token_encrypted"),
  refreshTokenEncrypted: text("refresh_token_encrypted"),
  expiresAt: timestamp("expires_at"),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantArtistIdReference: foreignKey({ name: "calendar_connections_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
}));

export const schedulingConnections = pgTable("scheduling_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  squarePaymentsAuthorized:boolean('square_payments_authorized').notNull().default(false),
  squareEnvironment:text('square_environment'),
  provider: text("provider").notNull(),
  externalAccountId: text("external_account_id").notNull(),
  accountName: text("account_name"),
  accessTokenEncrypted: text("access_token_encrypted").notNull(),
  refreshTokenEncrypted: text("refresh_token_encrypted"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  locationId: text("location_id"),
  locationTimezone: text("location_timezone"),
  teamMemberId: text("team_member_id"),
  status: text("status").default("CONNECTED").notNull(),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("scheduling_connections_id_organization_uidx").on(table.id, table.organizationId),
  tenantArtistIdReference: foreignKey({ name: "scheduling_connections_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  artistUnique: uniqueIndex("scheduling_connections_organization_artist_uidx").on(table.organizationId, table.artistId),
  tenantStatus: index("scheduling_connections_tenant_status_idx").on(table.organizationId, table.status)
}));

// Catalog-only credentials never participate in scheduling-provider selection.
export const squareCatalogConnections = pgTable("square_catalog_connections", {
 id: uuid("id").defaultRandom().primaryKey(),
 organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
 artistId: uuid("artist_id").notNull(),
 merchantId: text("merchant_id").notNull(),
 accessTokenEncrypted: text("access_token_encrypted").notNull(),
 refreshTokenEncrypted: text("refresh_token_encrypted").notNull(),
 expiresAt: timestamp("expires_at", {withTimezone:true}).notNull(),
 status: text("status").default("CONNECTED").notNull(),
 updatedAt: timestamp("updated_at", {withTimezone:true}).defaultNow().notNull(),
}, table=>({
 artistUnique:uniqueIndex("square_catalog_connections_artist_uidx").on(table.organizationId,table.artistId),
 tenantArtist:foreignKey({name:"square_catalog_connections_artist_tenant_fk",columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),
}));
export const squareCatalogOAuthStates = pgTable("square_catalog_oauth_states", {
 tokenHash:text("token_hash").primaryKey(),
 userId:uuid("user_id").notNull(),
 organizationId:uuid("organization_id").references(()=>organizations.id).notNull(),
 artistId:uuid("artist_id").notNull(),
 expiresAt:timestamp("expires_at",{withTimezone:true}).notNull(),
},table=>({
 tenantUser:foreignKey({name:"square_catalog_oauth_states_user_tenant_fk",columns:[table.userId,table.organizationId],foreignColumns:[users.id,users.organizationId]}),
 tenantArtist:foreignKey({name:"square_catalog_oauth_states_artist_tenant_fk",columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),
}));

export const serviceProviderMappings = pgTable("service_provider_mappings", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  schedulingConnectionId: uuid("scheduling_connection_id").references(() => schedulingConnections.id, { onDelete: "cascade" }).notNull(),
  serviceId: uuid("service_id").references(() => services.id).notNull(),
  locationId: text("location_id").notNull(),
  externalServiceVariationId: text("external_service_variation_id").notNull(),
  externalServiceVariationVersion: bigint("external_service_variation_version", { mode: "bigint" }),
  externalTeamMemberId: text("external_team_member_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantArtistIdReference: foreignKey({ name: "service_provider_mappings_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantSchedulingConnectionIdReference: foreignKey({ name: "service_provider_mappings_scheduling_connection_id_tenant_fk", columns: [table.schedulingConnectionId, table.organizationId], foreignColumns: [schedulingConnections.id, schedulingConnections.organizationId] }).onDelete("cascade"),
  tenantServiceIdReference: foreignKey({ name: "service_provider_mappings_service_id_tenant_fk", columns: [table.serviceId, table.organizationId], foreignColumns: [services.id, services.organizationId] }),
  locationMappingUnique: uniqueIndex("service_provider_mappings_connection_service_location_uidx").on(table.schedulingConnectionId, table.serviceId, table.locationId),
  tenantService: index("service_provider_mappings_tenant_service_idx").on(table.organizationId, table.artistId, table.serviceId)
}));

export const payments = pgTable("payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  appointmentId: uuid("appointment_id").references(() => appointments.id).notNull(),
  provider: text("provider").notNull().default("stripe"),
  squareConnectionId:uuid('square_connection_id'),
  squareMerchantId:text('square_merchant_id'),
  squareLocationId:text('square_location_id'),
  squareEnvironment:text('square_environment'),
  stripeAccountId: text("stripe_account_id"),
  checkoutUrl: text("checkout_url"),
  purpose: text("purpose").notNull().default("DEPOSIT"),
  providerCheckoutSessionId: text("provider_checkout_session_id"),
  providerCheckoutLinkId: text("provider_checkout_link_id"),
  providerPaymentIntentId: text("provider_payment_intent_id"),
  refundedCents: integer("refunded_cents").notNull().default(0),
  providerRefundId: text("provider_refund_id"),
  refundRequestedByUserId: uuid("refund_requested_by_user_id").references(() => users.id),
  refundRequestedAt: timestamp("refund_requested_at", { withTimezone: true }),
  amountCents: integer("amount_cents").notNull(),
  tipCents: integer("tip_cents").notNull().default(0),
  status: text("status").notNull().default("PENDING"),
  currency: text("currency").notNull().default("usd"),
  confirmationMethod: text("confirmation_method"),
  confirmedByUserId: uuid("confirmed_by_user_id").references(() => users.id),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  squareConnectionTenant:foreignKey({columns:[table.squareConnectionId,table.organizationId],foreignColumns:[squarePaymentConnections.id,squarePaymentConnections.organizationId]}),
  squareOrderUnique:uniqueIndex('payments_square_order_uidx').on(table.squareMerchantId,table.squareEnvironment,table.providerCheckoutSessionId).where(sql`${table.provider}='square' AND ${table.squareMerchantId} IS NOT NULL AND ${table.providerCheckoutSessionId} IS NOT NULL`),
  squareBindingCheck:check('payments_square_binding_check',sql`(${table.squareMerchantId} IS NULL AND ${table.squareLocationId} IS NULL AND ${table.squareEnvironment} IS NULL) OR (${table.provider}='square' AND ${table.squareMerchantId} IS NOT NULL AND ${table.squareLocationId} IS NOT NULL AND ${table.squareEnvironment} IS NOT NULL AND ${table.squareEnvironment} IN ('sandbox','production'))`),
  refundAmountCheck: check("payments_refund_amount_check", sql`${table.refundedCents} >= 0 AND ${table.refundedCents} <= ${table.amountCents}`),
  tipAmountCheck: check("payments_tip_amount_check", sql`${table.tipCents} >= 0 AND ${table.tipCents} <= ${table.amountCents}`),
  tenantRefundUserReference: foreignKey({ name: "payments_refund_user_tenant_fk", columns: [table.refundRequestedByUserId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
  tenantAppointmentIdReference: foreignKey({ name: "payments_appointment_id_tenant_fk", columns: [table.appointmentId, table.organizationId], foreignColumns: [appointments.id, appointments.organizationId] }),
  tenantConfirmedByUserIdReference: foreignKey({ name: "payments_confirmed_by_user_id_tenant_fk", columns: [table.confirmedByUserId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
  confirmationMethodCheck: check("payments_confirmation_method_check", sql`${table.confirmationMethod} IS NULL OR ${table.confirmationMethod} IN ('SQUARE_WEBHOOK', 'STRIPE_WEBHOOK', 'MANUAL')`),
  confirmationAuditCheck: check("payments_manual_confirmation_audit_check", sql`${table.confirmationMethod} IS DISTINCT FROM 'MANUAL' OR (${table.confirmedByUserId} IS NOT NULL AND ${table.confirmedAt} IS NOT NULL)`),
}));

export const waiverTemplates = pgTable("waiver_templates", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  name: text("name").notNull(),
  version: integer("version").notNull().default(1),
  body: text("body").notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("waiver_templates_id_organization_uidx").on(table.id, table.organizationId),
}));

export const waiverSubmissions = pgTable("waiver_submissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  appointmentId: uuid("appointment_id").references(() => appointments.id).notNull(),
  clientId: uuid("client_id").references(() => clients.id),
  waiverTemplateId: uuid("waiver_template_id").references(() => waiverTemplates.id).notNull(),
  signedName: text("signed_name").notNull(),
  signatureData: text("signature_data"),
  signedAt: timestamp("signed_at").defaultNow().notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  documentHash: text("document_hash").notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("waiver_submissions_id_organization_uidx").on(table.id, table.organizationId),
  tenantAppointmentIdReference: foreignKey({ name: "waiver_submissions_appointment_id_tenant_fk", columns: [table.appointmentId, table.organizationId], foreignColumns: [appointments.id, appointments.organizationId] }),
  tenantClientIdReference: foreignKey({ name: "waiver_submissions_client_id_tenant_fk", columns: [table.clientId, table.organizationId], foreignColumns: [clients.id, clients.organizationId] }),
  tenantWaiverTemplateIdReference: foreignKey({ name: "waiver_submissions_waiver_template_id_tenant_fk", columns: [table.waiverTemplateId, table.organizationId], foreignColumns: [waiverTemplates.id, waiverTemplates.organizationId] }),
}));

export const waiverProviderConnections = pgTable("waiver_provider_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  provider: text("provider").notNull(),
  label: text("label").notNull(),
  credentialsEncrypted: text("credentials_encrypted"),
  settings: jsonb("settings"),
  webhookSecretHash: text("webhook_secret_hash"),
  webhookSecretEncrypted: text("webhook_secret_encrypted"),
  status: text("status").default("ACTIVE").notNull(),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("waiver_provider_connections_id_organization_uidx").on(table.id, table.organizationId),
}));

export const externalWaiverForms = pgTable("external_waiver_forms", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  connectionId: uuid("connection_id").references(() => waiverProviderConnections.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  externalFormId: text("external_form_id"),
  name: text("name").notNull(),
  formUrl: text("form_url").notNull(),
  category: text("category").default("GENERAL").notNull(),
  audience: text("audience").default("ANY").notNull(),
  artistId: uuid("artist_id").references(() => artists.id),
  serviceId: uuid("service_id").references(() => services.id),
  priority: integer("priority").default(100).notNull(),
  completionMode: text("completion_mode").default("MANUAL").notNull(),
  collectsMedicalData: boolean("collects_medical_data").default(false).notNull(),
  metadata: jsonb("metadata"),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("external_waiver_forms_id_organization_uidx").on(table.id, table.organizationId),
  tenantConnectionIdReference: foreignKey({ name: "external_waiver_forms_connection_id_tenant_fk", columns: [table.connectionId, table.organizationId], foreignColumns: [waiverProviderConnections.id, waiverProviderConnections.organizationId] }).onDelete("cascade"),
  tenantArtistIdReference: foreignKey({ name: "external_waiver_forms_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantServiceIdReference: foreignKey({ name: "external_waiver_forms_service_id_tenant_fk", columns: [table.serviceId, table.organizationId], foreignColumns: [services.id, services.organizationId] }),
}));

export const studioLogoAssets = pgTable("studio_logo_assets", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  contentType: text("content_type").notNull().default("image/webp"),
  byteLength: integer("byte_length").notNull(),
  sha256: text("sha256").notNull(),
  data: text("data").notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("studio_logo_assets_id_organization_uidx").on(table.id, table.organizationId),
  tenantCurrentIndex: uniqueIndex("studio_logo_assets_one_active_per_org_uidx").on(table.organizationId).where(sql`${table.active} = true`),
  imageTypeCheck: check("studio_logo_assets_content_type_check", sql`${table.contentType} = 'image/webp'`),
  imageLengthCheck: check("studio_logo_assets_byte_length_check", sql`${table.byteLength} BETWEEN 1 AND 524288`),
}));

// Published consent content is append-only; mutable work lives in separate drafts.
export const consentFormVersions = pgTable('consent_form_versions', {
 id:uuid('id').defaultRandom().primaryKey(),
 organizationId:uuid('organization_id').notNull().references(()=>organizations.id),
 formId:uuid('form_id').notNull(),
 version:integer('version').notNull(),
 name:text('name').notNull(),
 audience:text('audience').notNull(),
 definition:jsonb('definition').notNull(),
 templateId:uuid('template_id').notNull(),
 contentHash:text('content_hash').notNull(),
 createdByUserId:uuid('created_by_user_id'),
 createdAt:timestamp('created_at',{withTimezone:true}).defaultNow().notNull(),
},table=>[
 uniqueIndex('consent_versions_form_number_uidx').on(table.organizationId,table.formId,table.version),
 uniqueIndex('consent_versions_id_form_org_uidx').on(table.id,table.formId,table.organizationId),
 foreignKey({name:'consent_versions_form_tenant_fk',columns:[table.formId,table.organizationId],foreignColumns:[externalWaiverForms.id,externalWaiverForms.organizationId]}),
 foreignKey({name:'consent_versions_template_tenant_fk',columns:[table.templateId,table.organizationId],foreignColumns:[waiverTemplates.id,waiverTemplates.organizationId]}),
 foreignKey({name:'consent_versions_user_tenant_fk',columns:[table.createdByUserId,table.organizationId],foreignColumns:[users.id,users.organizationId]}),
 check('consent_versions_number_check',sql`${table.version} > 0`),
 check('consent_versions_audience_check',sql`${table.audience} IN ('ANY','ADULT','MINOR')`),
 check('consent_versions_hash_check',sql`${table.contentHash} ~ '^[a-f0-9]{64}$'`),
]);
export const consentFormDrafts = pgTable('consent_form_drafts', {
 id:uuid('id').defaultRandom().primaryKey(),
 organizationId:uuid('organization_id').notNull().references(()=>organizations.id),
 formId:uuid('form_id').notNull(),
 name:text('name').notNull(),audience:text('audience').notNull(),definition:jsonb('definition').notNull(),
 revision:integer('revision').default(1).notNull(),baseVersion:integer('base_version').notNull(),
 updatedByUserId:uuid('updated_by_user_id').notNull(),
 updatedAt:timestamp('updated_at',{withTimezone:true}).defaultNow().notNull(),
},table=>[
 uniqueIndex('consent_drafts_form_uidx').on(table.organizationId,table.formId),
 foreignKey({name:'consent_drafts_form_tenant_fk',columns:[table.formId,table.organizationId],foreignColumns:[externalWaiverForms.id,externalWaiverForms.organizationId]}),
 foreignKey({name:'consent_drafts_user_tenant_fk',columns:[table.updatedByUserId,table.organizationId],foreignColumns:[users.id,users.organizationId]}),
 check('consent_drafts_revision_check',sql`${table.revision} > 0 AND ${table.baseVersion} >= 0`),
 check('consent_drafts_audience_check',sql`${table.audience} IN ('ANY','ADULT','MINOR')`),
]);

export const externalWaiverAssignments = pgTable("external_waiver_assignments", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  waiverFormId: uuid("waiver_form_id").references(() => externalWaiverForms.id).notNull(),
  appointmentId: uuid("appointment_id").references(() => appointments.id).notNull(),
  clientId: uuid("client_id").references(() => clients.id),
  nativeVersionId: uuid("native_version_id"),
  trackingTokenHash: text("tracking_token_hash").notNull().unique(),
  providerSubmissionId: text("provider_submission_id"),
  status: text("status").default("PENDING").notNull(),
  deliveryChannel: text("delivery_channel").default("SMS").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  lastReminderAt: timestamp("last_reminder_at", { withTimezone: true }),
  providerMetadata: jsonb("provider_metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  nativeVersionReference: foreignKey({name:"waiver_assignment_native_version_fk",columns:[table.nativeVersionId,table.waiverFormId,table.organizationId],foreignColumns:[consentFormVersions.id,consentFormVersions.formId,consentFormVersions.organizationId]}),
  tenantIdentityUnique: uniqueIndex("external_waiver_assignments_id_organization_uidx").on(table.id, table.organizationId),
  tenantWaiverFormIdReference: foreignKey({ name: "external_waiver_assignments_waiver_form_id_tenant_fk", columns: [table.waiverFormId, table.organizationId], foreignColumns: [externalWaiverForms.id, externalWaiverForms.organizationId] }),
  tenantAppointmentIdReference: foreignKey({ name: "external_waiver_assignments_appointment_id_tenant_fk", columns: [table.appointmentId, table.organizationId], foreignColumns: [appointments.id, appointments.organizationId] }),
  tenantClientIdReference: foreignKey({ name: "external_waiver_assignments_client_id_tenant_fk", columns: [table.clientId, table.organizationId], foreignColumns: [clients.id, clients.organizationId] }),
}));

// Private identity images are encrypted separately from immutable signed form evidence.
export const waiverIdentityDocuments = pgTable('waiver_identity_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').references(() => organizations.id).notNull(),
  assignmentId: uuid('assignment_id').notNull(),
  submissionId: uuid('submission_id').notNull(),
  fieldId: text('field_id').notNull(),
  contentType: text('content_type').notNull(),
  byteLength: integer('byte_length').notNull(),
  sha256: text('sha256').notNull(),
  encryptedImage: text('encrypted_image').notNull(),
  createdAt: timestamp('created_at', {withTimezone:true}).defaultNow().notNull(),
}, table => ({
  assignmentUnique: uniqueIndex('waiver_identity_documents_assignment_uidx').on(table.assignmentId),
  tenantAssignmentReference: foreignKey({name:'waiver_identity_documents_assignment_tenant_fk',columns:[table.assignmentId,table.organizationId],foreignColumns:[externalWaiverAssignments.id,externalWaiverAssignments.organizationId]}),
  tenantSubmissionReference: foreignKey({name:'waiver_identity_documents_submission_tenant_fk',columns:[table.submissionId,table.organizationId],foreignColumns:[waiverSubmissions.id,waiverSubmissions.organizationId]}),
  imageSizeCheck: check('waiver_identity_documents_size_check',sql`${table.byteLength} > 0 AND ${table.byteLength} <= 2097152`),
  imageTypeCheck: check('waiver_identity_documents_type_check',sql`${table.contentType} = 'image/jpeg'`),
  imageHashCheck: check('waiver_identity_documents_hash_check',sql`${table.sha256} ~ '^[a-f0-9]{64}$'`),
}));

export const requestForms = pgTable('request_forms', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  artistId: uuid('artist_id').notNull(),
  name: text('name').notNull(),
  requestType: text('request_type').notNull(),
  definition: jsonb('definition').notNull(),
  version: integer('version').notNull().default(1),
  tokenHash: text('token_hash').notNull().unique(),
  tokenEncrypted: text('token_encrypted').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', {withTimezone:true}).notNull().defaultNow(),
}, table => ({
  tenantIdentityUnique: uniqueIndex('request_forms_id_organization_uidx').on(table.id, table.organizationId),
  tenantArtist: foreignKey({name:'request_forms_artist_tenant_fk',columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),
  typeCheck: check('request_forms_type_check',sql`${table.requestType} IN ('PIERCING_REQUEST','TATTOO_REQUEST','HAIR_REQUEST','NAILS_REQUEST','ESTHETICS_REQUEST','BARBER_REQUEST','MASSAGE_REQUEST','GENERAL_REQUEST')`),
  versionCheck: check('request_forms_version_check',sql`${table.version} > 0`),
}));

export const requestSubmissions = pgTable('request_submissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  formId: uuid('form_id').notNull(),
  artistId: uuid('artist_id').notNull(),
  requestType: text('request_type').notNull(),
  clientName: text('client_name').notNull(),
  definition: jsonb('definition').notNull(),
  answers: jsonb('answers').notNull(),
  idempotencyKey: uuid('idempotency_key').notNull(),
  payloadHash: text('payload_hash').notNull(),
  createdAt: timestamp('created_at', {withTimezone:true}).notNull().defaultNow(),
}, table => ({
  tenantIdentityUnique: uniqueIndex('request_submissions_id_organization_uidx').on(table.id, table.organizationId),
  replayUnique: uniqueIndex('request_submissions_form_replay_uidx').on(table.formId, table.idempotencyKey),
  tenantForm: foreignKey({name:'request_submissions_form_tenant_fk',columns:[table.formId,table.organizationId],foreignColumns:[requestForms.id,requestForms.organizationId]}),
  tenantArtist: foreignKey({name:'request_submissions_artist_tenant_fk',columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),
  typeCheck: check('request_submissions_type_check',sql`${table.requestType} IN ('PIERCING_REQUEST','TATTOO_REQUEST','HAIR_REQUEST','NAILS_REQUEST','ESTHETICS_REQUEST','BARBER_REQUEST','MASSAGE_REQUEST','GENERAL_REQUEST')`),
  hashCheck: check('request_submissions_hash_check',sql`${table.payloadHash} ~ '^[a-f0-9]{64}$'`),
}));

export const requestAttachments = pgTable('request_attachments', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  submissionId: uuid('submission_id').notNull(),
  fieldId: text('field_id').notNull(),
  contentType: text('content_type').notNull(),
  byteLength: integer('byte_length').notNull(),
  sha256: text('sha256').notNull(),
  encryptedImage: text('encrypted_image').notNull(),
  createdAt: timestamp('created_at', {withTimezone:true}).notNull().defaultNow(),
}, table => ({
  submissionFieldUnique: uniqueIndex('request_attachments_submission_field_uidx').on(table.submissionId,table.fieldId),
  tenantSubmission: foreignKey({name:'request_attachments_submission_tenant_fk',columns:[table.submissionId,table.organizationId],foreignColumns:[requestSubmissions.id,requestSubmissions.organizationId]}),
  sizeCheck: check('request_attachments_size_check',sql`${table.byteLength} BETWEEN 1 AND 2097152`),
  typeCheck: check('request_attachments_type_check',sql`${table.contentType} = 'image/jpeg'`),
  hashCheck: check('request_attachments_hash_check',sql`${table.sha256} ~ '^[a-f0-9]{64}$'`),
}));

export const requestNotifications = pgTable('request_notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  submissionId: uuid('submission_id').notNull(),
  userId: uuid('user_id').notNull(),
  readAt: timestamp('read_at', {withTimezone:true}),
  createdAt: timestamp('created_at', {withTimezone:true}).notNull().defaultNow(),
}, table => ({
  recipientUnique: uniqueIndex('request_notifications_recipient_uidx').on(table.submissionId,table.userId),
  recipientIndex: index('request_notifications_user_created_idx').on(table.organizationId,table.userId,table.createdAt),
  tenantSubmission: foreignKey({name:'request_notifications_submission_tenant_fk',columns:[table.submissionId,table.organizationId],foreignColumns:[requestSubmissions.id,requestSubmissions.organizationId]}),
  tenantUser: foreignKey({name:'request_notifications_user_tenant_fk',columns:[table.userId,table.organizationId],foreignColumns:[users.id,users.organizationId]}),
}));

export const externalWaiverEvents = pgTable("external_waiver_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  assignmentId: uuid("assignment_id").references(() => externalWaiverAssignments.id, { onDelete: "cascade" }).notNull(),
  userId: uuid("user_id").references(() => users.id),
  action: text("action").notNull(),
  details: jsonb("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  tenantAssignmentIdReference: foreignKey({ name: "external_waiver_events_assignment_id_tenant_fk", columns: [table.assignmentId, table.organizationId], foreignColumns: [externalWaiverAssignments.id, externalWaiverAssignments.organizationId] }).onDelete("cascade"),
  tenantUserIdReference: foreignKey({ name: "external_waiver_events_user_id_tenant_fk", columns: [table.userId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
}));

export const agentActions = pgTable("agent_actions", {
  id: uuid("id").defaultRandom().primaryKey(),
  agentRunId: uuid("agent_run_id").references(() => agentRuns.id).notNull(),
  toolName: text("tool_name").notNull(),
  arguments: jsonb("arguments").notNull(),
  result: jsonb("result"),
  success: boolean("success").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull()
});


export const twilioAccounts = pgTable("twilio_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull().unique(),
  accountSid: text("account_sid").notNull().unique(),
  authTokenEncrypted: text("auth_token_encrypted").notNull(),
  status: text("status").notNull().default("ACTIVE"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("twilio_accounts_id_organization_uidx").on(table.id, table.organizationId),
  tenantArtistIdReference: foreignKey({ name: "twilio_accounts_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
}));

// Explicit legal ownership; existing resources are deliberately not backfilled.
export const legalCustomers = pgTable("legal_customers", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull().unique(),
  customerType: text("customer_type").notNull(),
  legalName: text("legal_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => ({
  tenantIdentityUnique: uniqueIndex("legal_customers_id_organization_uidx").on(table.id, table.organizationId),
  customerTypeCheck: check("legal_customers_type_check", sql`${table.customerType} IN ('STUDIO', 'INDEPENDENT_BUSINESS')`),
  legalNameCheck: check("legal_customers_name_check", sql`length(btrim(${table.legalName})) > 0`),
}));

export const legalCustomerAccounts = pgTable("legal_customer_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  legalCustomerId: uuid("legal_customer_id").notNull().unique(),
  twilioAccountId: uuid("twilio_account_id").notNull().unique(),
  verifiedByUserId: uuid("verified_by_user_id").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }).notNull(),
  verificationReference: text("verification_reference").notNull(),
}, table => ({
  tenantCustomerReference: foreignKey({ name: "legal_customer_accounts_customer_tenant_fk", columns: [table.legalCustomerId, table.organizationId], foreignColumns: [legalCustomers.id, legalCustomers.organizationId] }),
  tenantAccountReference: foreignKey({ name: "legal_customer_accounts_account_tenant_fk", columns: [table.twilioAccountId, table.organizationId], foreignColumns: [twilioAccounts.id, twilioAccounts.organizationId] }),
  tenantVerifierReference: foreignKey({ name: "legal_customer_accounts_verifier_tenant_fk", columns: [table.verifiedByUserId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
  verificationReferenceCheck: check("legal_customer_accounts_reference_check", sql`length(btrim(${table.verificationReference})) > 0`),
}));

export const twilioMessagingServices = pgTable("twilio_messaging_services", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull().unique(),
  twilioAccountId: uuid("twilio_account_id").references(() => twilioAccounts.id).notNull(),
  serviceSid: text("service_sid").notNull().unique(),
  status: text("status").notNull().default("ACTIVE"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("twilio_messaging_services_id_organization_uidx").on(table.id, table.organizationId),
  tenantArtistIdReference: foreignKey({ name: "twilio_messaging_services_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantTwilioAccountIdReference: foreignKey({ name: "twilio_messaging_services_twilio_account_id_tenant_fk", columns: [table.twilioAccountId, table.organizationId], foreignColumns: [twilioAccounts.id, twilioAccounts.organizationId] }),
}));

export const phoneNumbers = pgTable("phone_numbers", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  phoneNumber: text("phone_number").notNull().unique(),
  provider: text("provider").notNull().default("twilio"),
  twilioAccountId: uuid("twilio_account_id").references(() => twilioAccounts.id),
  twilioPhoneNumberSid: text("twilio_phone_number_sid").unique(),
  twilioMessagingServiceSid: text("twilio_messaging_service_sid"),
  complianceStatus: text("compliance_status").default("NOT_REGISTERED").notNull(),
  lifecycleRole: text("lifecycle_role").default("PRIMARY").notNull(),
  isPrimary: boolean("is_primary").default(true).notNull(),
  retireAfter: timestamp("retire_after"),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantIdentityUnique: uniqueIndex("phone_numbers_id_organization_uidx").on(table.id, table.organizationId),
  tenantArtistIdReference: foreignKey({ name: "phone_numbers_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantTwilioAccountIdReference: foreignKey({ name: "phone_numbers_twilio_account_id_tenant_fk", columns: [table.twilioAccountId, table.organizationId], foreignColumns: [twilioAccounts.id, twilioAccounts.organizationId] }),
}));

export const studioSmsSetups = pgTable("studio_sms_setups", {
  organizationId: uuid("organization_id").primaryKey().references(() => organizations.id),
  artistId: uuid("artist_id").notNull(),
  phoneNumberId: uuid("phone_number_id"),
  confirmedBy: uuid("confirmed_by").notNull(),
  detailsEncrypted: text("details_encrypted"),
  status: text("status").notNull().default("QUEUED"),
  nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  artistTenant: foreignKey({columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId]}),
  phoneTenant: foreignKey({columns: [table.phoneNumberId, table.organizationId], foreignColumns: [phoneNumbers.id, phoneNumbers.organizationId]}),
  confirmerTenant: foreignKey({columns: [table.confirmedBy, table.organizationId], foreignColumns: [users.id, users.organizationId]}),
  statusCheck: check("studio_sms_setups_reservation_status_check", sql`${table.status} IN ('QUEUED','PROCESSING','NUMBER_ASSIGNED','PENDING_REVIEW','APPROVED','ACTION_REQUIRED')`),
  dueIndex: index("studio_sms_setups_due_idx").on(table.nextCheckAt).where(sql`${table.status} IN ('QUEUED','PENDING_REVIEW')`),
}));

export const phoneNumberPortRequests = pgTable("phone_number_port_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  twilioAccountId: uuid("twilio_account_id").references(() => twilioAccounts.id).notNull(),
  messagingServiceId: uuid("messaging_service_id").references(() => twilioMessagingServices.id).notNull(),
  temporaryPhoneNumberId: uuid("temporary_phone_number_id").references(() => phoneNumbers.id),
  phoneNumber: text("phone_number").notNull(),
  numberType: text("number_type"),
  portabilityStatus: text("portability_status").default("NOT_CHECKED").notNull(),
  pinRequired: boolean("pin_required").default(false).notNull(),
  carrierAccountNumberEncrypted: text("carrier_account_number_encrypted"),
  carrierPinEncrypted: text("carrier_pin_encrypted"),
  carrierCustomerName: text("carrier_customer_name"),
  carrierAccountPhone: text("carrier_account_phone"),
  billingStreet: text("billing_street"),
  billingStreet2: text("billing_street_2"),
  billingCity: text("billing_city"),
  billingRegion: text("billing_region"),
  billingPostalCode: text("billing_postal_code"),
  billingCountry: text("billing_country").default("US"),
  authorizedRepresentative: text("authorized_representative"),
  authorizedRepresentativeEmail: text("authorized_representative_email"),
  voiceForwardTo: text("voice_forward_to"),
  providerDocumentSid: text("provider_document_sid"),
  providerRequestSid: text("provider_request_sid").unique(),
  providerPhoneNumberSid: text("provider_phone_number_sid"),
  supportTicketId: text("support_ticket_id"),
  status: text("status").default("DRAFT").notNull(),
  rejectionReasonCode: text("rejection_reason_code"),
  rejectionReason: text("rejection_reason"),
  targetPortDate: date("target_port_date"),
  confirmedPortAt: timestamp("confirmed_port_at", { withTimezone: true }),
  providerPayload: jsonb("provider_payload"),
  submittedAt: timestamp("submitted_at"),
  completedAt: timestamp("completed_at"),
  lastStatusCheckedAt: timestamp("last_status_checked_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantArtistIdReference: foreignKey({ name: "phone_number_port_requests_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantTwilioAccountIdReference: foreignKey({ name: "phone_number_port_requests_twilio_account_id_tenant_fk", columns: [table.twilioAccountId, table.organizationId], foreignColumns: [twilioAccounts.id, twilioAccounts.organizationId] }),
  tenantMessagingServiceIdReference: foreignKey({ name: "phone_number_port_requests_messaging_service_id_tenant_fk", columns: [table.messagingServiceId, table.organizationId], foreignColumns: [twilioMessagingServices.id, twilioMessagingServices.organizationId] }),
  tenantTemporaryPhoneNumberIdReference: foreignKey({ name: "phone_number_port_requests_temporary_phone_number_id_tenant_fk", columns: [table.temporaryPhoneNumberId, table.organizationId], foreignColumns: [phoneNumbers.id, phoneNumbers.organizationId] }),
}));

export const automationJobs = pgTable("automation_jobs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  clientId: uuid("client_id").references(() => clients.id).notNull(),
  appointmentId: uuid("appointment_id").references(() => appointments.id),
  conversationId: uuid("conversation_id").references(() => conversations.id),
  resultMessageId: uuid("result_message_id").references(() => messages.id),
  dedupeKey: text("dedupe_key").notNull(),
  type: text("type").notNull(),
  channel: text("channel").notNull().default("SMS"),
  runAt: timestamp("run_at", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("PENDING"),
  attemptCount: integer("attempt_count").default(0).notNull(),
  maxAttempts: integer("max_attempts").default(5).notNull(),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  lockExpiresAt: timestamp("lock_expires_at", { withTimezone: true }),
  lockToken: uuid("lock_token"),
  lastErrorCode: text("last_error_code"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  payload: jsonb("payload"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, table => ({
  appointmentStatusIndex: index("automation_jobs_appointment_status_idx").on(table.appointmentId, table.status),
  tenantArtistIdReference: foreignKey({ name: "automation_jobs_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantClientIdReference: foreignKey({ name: "automation_jobs_client_id_tenant_fk", columns: [table.clientId, table.organizationId], foreignColumns: [clients.id, clients.organizationId] }),
  tenantAppointmentIdReference: foreignKey({ name: "automation_jobs_appointment_id_tenant_fk", columns: [table.appointmentId, table.organizationId], foreignColumns: [appointments.id, appointments.organizationId] }),
  tenantConversationIdReference: foreignKey({ name: "automation_jobs_conversation_id_tenant_fk", columns: [table.conversationId, table.organizationId], foreignColumns: [conversations.id, conversations.organizationId] }),
  dedupe: uniqueIndex("automation_jobs_organization_dedupe_uidx").on(table.organizationId, table.dedupeKey),
  due: index("automation_jobs_due_idx").on(table.status, table.runAt, table.id),
  conversation: index("automation_jobs_conversation_idx").on(table.conversationId, table.status),
  resultMessageUnique: uniqueIndex("automation_jobs_result_message_uidx").on(table.resultMessageId).where(sql`${table.resultMessageId} IS NOT NULL`),
  lifecycleCheck: check("automation_jobs_lifecycle_check", sql`${table.status} IN ('PENDING', 'PROCESSING', 'SENDING', 'RETRY', 'COMPLETED', 'FAILED', 'DELIVERY_UNKNOWN', 'CANCELLED')`),
  attemptsCheck: check("automation_jobs_attempts_check", sql`${table.attemptCount} >= 0 AND ${table.maxAttempts} >= 1`),
}));

export const legalDocuments = pgTable("legal_documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  type: text("type").notNull(),
  version: integer("version").notNull().default(1),
  status: text("status").notNull().default("DRAFT"),
  title: text("title").notNull(),
  content: text("content").notNull(),
  effectiveDate: date("effective_date").notNull(),
  generatedAt: timestamp("generated_at").defaultNow().notNull(),
  reviewedAt: timestamp("reviewed_at"),
  acceptedAt: timestamp("accepted_at"),
  publishedAt: timestamp("published_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});

export const complianceProfiles = pgTable("compliance_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull().unique(),
  businessName: text("business_name").notNull(),
  businessAddress: text("business_address").notNull(),
  contactEmail: text("contact_email").notNull(),
  websiteUrl: text("website_url").notNull(),
  smsEnabled: boolean("sms_enabled").default(false).notNull(),
  legalPagesAcceptedAt: timestamp("legal_pages_accepted_at"),
  privacyPolicyUrl: text("privacy_policy_url"),
  termsUrl: text("terms_url"),
  businessType: text("business_type"),
  businessRegistrationType: text("business_registration_type").default("EIN"),
  businessRegistrationNumberEncrypted: text("business_registration_number_encrypted"),
  businessRegistrationNumberLast4: text("business_registration_number_last4"),
  contactFirstName: text("contact_first_name"),
  contactLastName: text("contact_last_name"),
  contactPhone: text("contact_phone"),
  representativeBusinessTitle: text("representative_business_title"),
  representativeJobPosition: text("representative_job_position"),
  addressLine1: text("address_line_1"),
  addressLine2: text("address_line_2"),
  city: text("city"),
  region: text("region"),
  postalCode: text("postal_code"),
  countryCode: text("country_code").default("US"),
  industry: text("industry"),
  businessIdentity: text("business_identity").default("direct_customer"),
  businessRegions: text("business_regions").default("USA_AND_CANADA"),
  companyType: text("company_type").default("private"),
  brandType: text("brand_type").default("STANDARD"),
  campaignUseCase: text("campaign_use_case"),
  campaignDescription: text("campaign_description"),
  messageFlow: text("message_flow"),
  sampleMessages: jsonb("sample_messages"),
  optInKeywords: jsonb("opt_in_keywords"),
  helpMessage: text("help_message"),
  optOutMessage: text("opt_out_message"),
  hasEmbeddedLinks: boolean("has_embedded_links").default(false).notNull(),
  hasEmbeddedPhoneNumbers: boolean("has_embedded_phone_numbers").default(false).notNull(),
  subscriberOptIn: boolean("subscriber_opt_in").default(true).notNull(),
  submittedAt: timestamp("submitted_at"),
  lastStatusCheckedAt: timestamp("last_status_checked_at"),
  twilioCustomerProfileSid: text("twilio_customer_profile_sid"),
  twilioTrustProductSid: text("twilio_trust_product_sid"),
  twilioBrandSid: text("twilio_brand_sid"),
  twilioCampaignSid: text("twilio_campaign_sid"),
  twilioArtifacts: jsonb("twilio_artifacts"),
  providerErrors: jsonb("provider_errors"),
  customerProfileStatus: text("customer_profile_status"),
  trustProductStatus: text("trust_product_status"),
  brandStatus: text("brand_status"),
  activatedAt: timestamp("activated_at"),
  status: text("status").default("NOT_STARTED").notNull(),
  statusMessage: text("status_message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});

export const a2pCampaigns = pgTable("a2p_campaigns", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  messagingServiceId: uuid("messaging_service_id").references(() => twilioMessagingServices.id).notNull().unique(),
  twilioAccountId: uuid("twilio_account_id").references(() => twilioAccounts.id).notNull(),
  providerCampaignSid: text("provider_campaign_sid").unique(),
  status: text("status").default("NOT_STARTED").notNull(),
  errors: jsonb("errors"),
  submittedAt: timestamp("submitted_at"),
  approvedAt: timestamp("approved_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantArtistIdReference: foreignKey({ name: "a2p_campaigns_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantMessagingServiceIdReference: foreignKey({ name: "a2p_campaigns_messaging_service_id_tenant_fk", columns: [table.messagingServiceId, table.organizationId], foreignColumns: [twilioMessagingServices.id, twilioMessagingServices.organizationId] }),
  tenantTwilioAccountIdReference: foreignKey({ name: "a2p_campaigns_twilio_account_id_tenant_fk", columns: [table.twilioAccountId, table.organizationId], foreignColumns: [twilioAccounts.id, twilioAccounts.organizationId] }),
}));

export const complianceEvents = pgTable("compliance_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  phase: text("phase").notNull(),
  action: text("action").notNull(),
  status: text("status").notNull(),
  providerSid: text("provider_sid"),
  details: jsonb("details"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});

export const studioActivations = pgTable("studio_activations", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull().unique(),
  numberStrategy: text("number_strategy").default("TEMPORARY").notNull(),
  inboundSmsTestedAt: timestamp("inbound_sms_tested_at", { withTimezone: true }),
  outboundSmsTestedAt: timestamp("outbound_sms_tested_at", { withTimezone: true }),
  voiceTestedAt: timestamp("voice_tested_at", { withTimezone: true }),
  status: text("status").default("IN_PROGRESS").notNull(),
  activatedAt: timestamp("activated_at", { withTimezone: true }),
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
}, table => ({
  tenantArtistIdReference: foreignKey({ name: "studio_activations_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
}));

export const studioActivationEvents = pgTable("studio_activation_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").references(() => organizations.id).notNull(),
  artistId: uuid("artist_id").references(() => artists.id).notNull(),
  userId: uuid("user_id").references(() => users.id),
  action: text("action").notNull(),
  status: text("status").notNull(),
  details: jsonb("details"),
  createdAt: timestamp("created_at").defaultNow().notNull()
}, table => ({
  tenantArtistIdReference: foreignKey({ name: "studio_activation_events_artist_id_tenant_fk", columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  tenantUserIdReference: foreignKey({ name: "studio_activation_events_user_id_tenant_fk", columns: [table.userId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
}));

export const twilioProvisionOperations = pgTable('twilio_provision_operations', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  artistId: uuid('artist_id').notNull(),
  twilioAccountId: uuid('twilio_account_id').notNull(),
  step: text('step').notNull(),
  status: text('status').notNull().default('INTENT'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  reviewedByUserId: uuid('reviewed_by_user_id'),
  reviewReference: text('review_reference'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true })
}, table => [
  uniqueIndex('twilio_provision_operations_step_uidx').on(table.organizationId, table.artistId, table.step),
  foreignKey({ name: 'twilio_provision_operations_artist_tenant_fk', columns: [table.artistId, table.organizationId], foreignColumns: [artists.id, artists.organizationId] }),
  foreignKey({ name: 'twilio_provision_operations_account_tenant_fk', columns: [table.twilioAccountId, table.organizationId], foreignColumns: [twilioAccounts.id, twilioAccounts.organizationId] }),
  foreignKey({ name: 'twilio_provision_operations_reviewer_tenant_fk', columns: [table.reviewedByUserId, table.organizationId], foreignColumns: [users.id, users.organizationId] }),
  check('twilio_provision_operations_review_check', sql`(${table.reviewedAt} IS NULL AND ${table.reviewedByUserId} IS NULL AND ${table.reviewReference} IS NULL) OR (${table.reviewedAt} IS NOT NULL AND ${table.reviewedByUserId} IS NOT NULL AND ${table.reviewReference} IS NOT NULL AND length(btrim(${table.reviewReference})) > 0 AND ${table.status} = 'COMPLETED')`),
  check('twilio_provision_operations_status_check', sql`${table.status} IN ('INTENT', 'COMPLETED')`),
  check('twilio_provision_operations_step_check', sql`${table.step} IN ('SERVICE', 'NUMBER', 'ASSOCIATE')`)
]);

export const twilioAccountCreationIntents = pgTable('twilio_account_creation_intents', {
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().unique().references(() => organizations.id),
  legalCustomerId: uuid('legal_customer_id').notNull(),
  artistId: uuid('artist_id').notNull(),
  requestedByUserId: uuid('requested_by_user_id').notNull(),
  twilioAccountId: uuid('twilio_account_id'),
  status: text('status').notNull().default('INTENT'),
  createdAt: timestamp('created_at',{withTimezone:true}).defaultNow().notNull(),
  completedAt: timestamp('completed_at',{withTimezone:true})
},table=>[
  foreignKey({name:'account_creation_customer_tenant_fk',columns:[table.legalCustomerId,table.organizationId],foreignColumns:[legalCustomers.id,legalCustomers.organizationId]}),
  foreignKey({name:'account_creation_artist_tenant_fk',columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),
  foreignKey({name:'account_creation_requester_tenant_fk',columns:[table.requestedByUserId,table.organizationId],foreignColumns:[users.id,users.organizationId]}),
  foreignKey({name:'account_creation_account_tenant_fk',columns:[table.twilioAccountId,table.organizationId],foreignColumns:[twilioAccounts.id,twilioAccounts.organizationId]}),
  check('account_creation_state_check',sql`(${table.status} = 'INTENT' AND ${table.twilioAccountId} IS NULL AND ${table.completedAt} IS NULL) OR (${table.status} = 'COMPLETED' AND ${table.twilioAccountId} IS NOT NULL AND ${table.completedAt} IS NOT NULL)`)
]);

export const calendarTimeOff = pgTable('calendar_time_off', {
 id:uuid('id').defaultRandom().primaryKey(),
 organizationId:uuid('organization_id').references(()=>organizations.id).notNull(),
 artistId:uuid('artist_id').notNull(),
 startsAt:timestamp('starts_at').notNull(),
 endsAt:timestamp('ends_at').notNull(),
 label:text('label').notNull().default('Time off'),
 createdAt:timestamp('created_at').defaultNow().notNull(),
},table=>({
 artist:foreignKey({name:'calendar_time_off_artist_tenant_fk',columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),
 range:check('calendar_time_off_range_check',sql`${table.endsAt}>${table.startsAt}`),
 lookup:index('calendar_time_off_artist_range_idx').on(table.organizationId,table.artistId,table.startsAt),
}));

// Payment authorization is independent of calendar/catalog authorization. Historical
// invoices keep their connection reference when an artist changes processors.
export const squarePaymentConnections=pgTable('square_payment_connections',{
 id:uuid('id').defaultRandom().primaryKey(),organizationId:uuid('organization_id').notNull(),artistId:uuid('artist_id').notNull(),
 merchantId:text('merchant_id').notNull(),environment:text('environment').notNull(),locationId:text('location_id'),
 accessTokenEncrypted:text('access_token_encrypted').notNull(),refreshTokenEncrypted:text('refresh_token_encrypted').notNull(),
 expiresAt:timestamp('expires_at',{withTimezone:true}).notNull(),status:text('status').notNull().default('CONNECTED'),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),
},t=>[
 uniqueIndex('square_payment_connection_identity_uidx').on(t.id,t.organizationId,t.artistId),
 uniqueIndex('square_payment_connection_org_uidx').on(t.id,t.organizationId),
 uniqueIndex('square_payment_connection_merchant_uidx').on(t.organizationId,t.artistId,t.merchantId,t.environment),
 foreignKey({columns:[t.artistId,t.organizationId],foreignColumns:[artists.id,artists.organizationId]}),
 check('square_payment_connection_env_check',sql`${t.environment} IN ('sandbox','production')`),
 check('square_payment_connection_status_check',sql`${t.status} IN ('CONNECTED','DISCONNECTED')`),
]);
export const artistPaymentSettings=pgTable('artist_payment_settings',{
 artistId:uuid('artist_id').primaryKey(),organizationId:uuid('organization_id').notNull(),processor:text('processor').notNull(),
 squareConnectionId:uuid('square_connection_id'),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),
},t=>[
 foreignKey({columns:[t.artistId,t.organizationId],foreignColumns:[artists.id,artists.organizationId]}),
 foreignKey({columns:[t.squareConnectionId,t.organizationId,t.artistId],foreignColumns:[squarePaymentConnections.id,squarePaymentConnections.organizationId,squarePaymentConnections.artistId]}),
 check('artist_payment_processor_check',sql`${t.processor} IN ('STRIPE','SQUARE') AND (${t.processor} <> 'SQUARE' OR ${t.squareConnectionId} IS NOT NULL)`),
]);

export const studioPaymentAccounts=pgTable('studio_payment_accounts',{
 livemode:boolean('livemode').notNull().default(false),
 organizationId:uuid('organization_id').references(()=>organizations.id).primaryKey(),
 stripeAccountId:text('stripe_account_id').notNull().unique(),
 chargesEnabled:boolean('charges_enabled').default(false).notNull(),
 payoutsEnabled:boolean('payouts_enabled').default(false).notNull(),
 detailsSubmitted:boolean('details_submitted').default(false).notNull(),
 updatedAt:timestamp('updated_at').defaultNow().notNull(),
});

// Merchandise and checkout sales are scoped to an artist within a studio.
export const retailItems = pgTable('retail_items', {
  artistId:uuid('artist_id').notNull().references(()=>artists.id),
  id: uuid('id').defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().references(()=>organizations.id),
  name:text('name').notNull(),category:text('category'),sku:text('sku'),
  priceCents:integer('price_cents'),taxBasisPoints:integer('tax_basis_points').notNull().default(0),
  active:boolean('active').notNull().default(true),
  createdAt:timestamp('created_at').notNull().defaultNow(),updatedAt:timestamp('updated_at').notNull().defaultNow(),
},table=>[foreignKey({columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),index('retail_items_org_idx').on(table.organizationId,table.artistId),check('retail_items_price_check',sql`${table.priceCents} BETWEEN 1 AND 100000000`),check('retail_items_tax_check',sql`${table.taxBasisPoints} BETWEEN 0 AND 10000`)]);
export const checkoutSales = pgTable('checkout_sales', {
 id:uuid('id').defaultRandom().primaryKey(),organizationId:uuid('organization_id').notNull().references(()=>organizations.id),
 artistId:uuid('artist_id').notNull().references(()=>artists.id),createdByUserId:uuid('created_by_user_id').notNull().references(()=>users.id),requestId:uuid('request_id').notNull(),
 lines:jsonb('lines').notNull(),subtotalCents:integer('subtotal_cents').notNull(),taxCents:integer('tax_cents').notNull(),tipCents:integer('tip_cents').notNull(),totalCents:integer('total_cents').notNull(),tender:text('tender').notNull(),note:text('note').notNull().default(''),createdAt:timestamp('created_at').notNull().defaultNow(),
},table=>[foreignKey({columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),check('checkout_sales_subtotal_check',sql`${table.subtotalCents} >= 0`),check('checkout_sales_tax_check',sql`${table.taxCents} >= 0`),check('checkout_sales_tip_check',sql`${table.tipCents} >= 0`),check('checkout_sales_total_check',sql`${table.totalCents} = ${table.subtotalCents} + ${table.taxCents} + ${table.tipCents} AND ${table.totalCents} BETWEEN 1 AND 100000000`),check('checkout_sales_tender_check',sql`${table.tender} IN ('CASH','EXTERNAL','CARD')`),uniqueIndex('checkout_sales_request_idx').on(table.organizationId,table.requestId),index('checkout_sales_artist_idx').on(table.organizationId,table.artistId)]);

export const checkoutCardAttempts = pgTable('checkout_card_attempts', {
 id:uuid('id').defaultRandom().primaryKey(),
 organizationId:uuid('organization_id').notNull().references(()=>organizations.id),
 artistId:uuid('artist_id').notNull().references(()=>artists.id),
 createdByUserId:uuid('created_by_user_id').notNull().references(()=>users.id),
 requestId:uuid('request_id').notNull(),cartHash:text('cart_hash').notNull(),
 stripeAccountId:text('stripe_account_id').notNull(),livemode:boolean('livemode').notNull(),
 sessionId:text('session_id'),paymentIntentId:text('payment_intent_id'),
 lines:jsonb('lines').notNull(),subtotalCents:integer('subtotal_cents').notNull(),taxCents:integer('tax_cents').notNull(),tipCents:integer('tip_cents').notNull(),totalCents:integer('total_cents').notNull(),
 note:text('note').notNull().default(''),status:text('status').notNull().default('PENDING'),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),
},table=>[
 foreignKey({columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),
 uniqueIndex('checkout_card_request_idx').on(table.organizationId,table.requestId),
 uniqueIndex('checkout_card_session_idx').on(table.sessionId),
 check('checkout_card_status_check',sql`${table.status} IN ('PENDING','PAID','EXPIRED')`),
 check('checkout_card_amount_check',sql`${table.subtotalCents} >= 0 AND ${table.taxCents} >= 0 AND ${table.tipCents} >= 0 AND ${table.totalCents} = ${table.subtotalCents}+${table.taxCents}+${table.tipCents} AND ${table.totalCents} BETWEEN 1 AND 100000000`),
]);

export const studioInvoices = pgTable('studio_invoices', {
 paymentProcessor:text('payment_processor').notNull().default('STRIPE'),squareConnectionId:uuid('square_connection_id'),
 squareMerchantId:text('square_merchant_id'),squareLocationId:text('square_location_id'),squareEnvironment:text('square_environment'),
 squareInvoiceId:text('square_invoice_id'),squareOrderId:text('square_order_id'),squareCustomerId:text('square_customer_id'),squarePaymentId:text('square_payment_id'),
 providerRefundId:text('provider_refund_id'),refundedCents:integer('refunded_cents').notNull().default(0),
 refundRequestedByUserId:uuid('refund_requested_by_user_id'),refundRequestedAt:timestamp('refund_requested_at',{withTimezone:true}),

 id:uuid('id').defaultRandom().primaryKey(),organizationId:uuid('organization_id').notNull().references(()=>organizations.id),artistId:uuid('artist_id').notNull().references(()=>artists.id),createdByUserId:uuid('created_by_user_id').notNull().references(()=>users.id),
 requestId:uuid('request_id').notNull(),clientId:uuid('client_id').references(()=>clients.id),smsStatus:text('sms_status').notNull().default('NOT_SENT'),smsProviderId:text('sms_provider_id'),emailStatus:text('email_status').notNull().default('NOT_SENT'),emailProviderId:text('email_provider_id'),clientName:text('client_name').notNull(),clientEmail:text('client_email').notNull(),lines:jsonb('lines').notNull(),totalCents:integer('total_cents').notNull(),dueDays:integer('due_days').notNull().default(30),note:text('note').notNull().default(''),status:text('status').notNull().default('DRAFT'),stripeAccountId:text('stripe_account_id'),stripeInvoiceId:text('stripe_invoice_id'),issuingAt:timestamp('issuing_at',{withTimezone:true}),hostedUrl:text('hosted_url'),createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),
},table=>[foreignKey({columns:[table.artistId,table.organizationId],foreignColumns:[artists.id,artists.organizationId]}),foreignKey({columns:[table.clientId,table.organizationId],foreignColumns:[clients.id,clients.organizationId]}),check('studio_invoice_sms_status_check',sql`${table.smsStatus} IN ('NOT_SENT','SENDING','SENT','UNKNOWN')`),check('studio_invoice_email_status_check',sql`${table.emailStatus} IN ('NOT_SENT','SENDING','SENT','UNKNOWN')`),uniqueIndex('studio_invoices_id_organization_uidx').on(table.id,table.organizationId),uniqueIndex('studio_invoices_request_idx').on(table.organizationId,table.requestId),index('studio_invoices_artist_idx').on(table.organizationId,table.artistId,table.createdAt),check('studio_invoice_due_days_check',sql`${table.dueDays} BETWEEN 1 AND 90`),check('studio_invoice_total_check',sql`${table.totalCents} BETWEEN 1 AND 100000000`),check('studio_invoice_status_check',sql`${table.status} IN ('DRAFT','ISSUING','OPEN','PAID','VOID','UNCOLLECTIBLE','REFUND_PENDING','REFUNDED','REFUND_REVIEW')`),foreignKey({columns:[table.squareConnectionId,table.organizationId,table.artistId],foreignColumns:[squarePaymentConnections.id,squarePaymentConnections.organizationId,squarePaymentConnections.artistId]}),foreignKey({columns:[table.refundRequestedByUserId,table.organizationId],foreignColumns:[users.id,users.organizationId]}),uniqueIndex('studio_invoice_square_reference_uidx').on(table.squareEnvironment,table.squareMerchantId,table.squareInvoiceId),uniqueIndex('studio_invoice_square_order_uidx').on(table.squareEnvironment,table.squareMerchantId,table.squareOrderId),check('studio_invoice_provider_check',sql`(${table.paymentProcessor}='STRIPE' AND ${table.squareConnectionId} IS NULL) OR (${table.paymentProcessor}='SQUARE' AND ${table.squareConnectionId} IS NOT NULL AND ${table.squareMerchantId} IS NOT NULL AND ${table.squareLocationId} IS NOT NULL AND ${table.squareEnvironment} IN ('sandbox','production') AND ${table.stripeAccountId} IS NULL AND ${table.stripeInvoiceId} IS NULL)`),check('studio_invoice_refund_amount_check',sql`${table.refundedCents} BETWEEN 0 AND ${table.totalCents}`)]);

export const invoiceNotifications = pgTable('invoice_notifications', {
 id:uuid('id').defaultRandom().primaryKey(),
 organizationId:uuid('organization_id').notNull().references(()=>organizations.id),
 invoiceId:uuid('invoice_id').notNull(),
 userId:uuid('user_id').notNull(),
 readAt:timestamp('read_at',{withTimezone:true}),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
},table=>[
 uniqueIndex('invoice_notifications_recipient_uidx').on(table.invoiceId,table.userId),
 index('invoice_notifications_user_created_idx').on(table.organizationId,table.userId,table.createdAt),
 foreignKey({name:'invoice_notifications_invoice_tenant_fk',columns:[table.invoiceId,table.organizationId],foreignColumns:[studioInvoices.id,studioInvoices.organizationId]}),
 foreignKey({name:'invoice_notifications_user_tenant_fk',columns:[table.userId,table.organizationId],foreignColumns:[users.id,users.organizationId]}),
]);

export const studioWebsiteDesigns=pgTable('studio_website_designs',{
 organizationId:uuid('organization_id').primaryKey().references(()=>organizations.id),
 draft:jsonb('draft'),published:jsonb('published'),version:integer('version').notNull().default(0),
 publishedAt:timestamp('published_at',{withTimezone:true}),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow()
},table=>({versionCheck:check('studio_website_designs_version_check',sql`${table.version}>=0`)}));
