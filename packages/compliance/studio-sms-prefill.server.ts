import 'server-only';
import { studioPolicyUrls } from './studio-policy-urls';
import { pool } from '@db';
import { appBaseUrl, consentDisclosure, normalizePhone } from '@/packages/consent';
import { loadConsentForm } from '@/packages/consent/server';
import { decryptComplianceSecret } from './secrets';
import { studioWebsiteUrl } from '@/packages/studio/website-link';
import { tollFreeFields } from './toll-free-input';

type RegistrationDraft = {
  legal_name: string;
  customer_type: 'STUDIO' | 'INDEPENDENT_BUSINESS' | null;
  website_url: string | null;
  business_address: string | null;
  address_line_2: string | null;
  address_line_1: string | null;
  city: string | null;
  region: string | null;
  postal_code: string | null;
  contact_first_name: string | null;
  contact_last_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  public_phone: string | null;
  has_saved_ein: boolean;
};

export async function loadStudioSmsPrefill(organizationId: string, artistId: string) {
  const [form, result] = await Promise.all([
    loadConsentForm(organizationId, artistId),
    pool.query<RegistrationDraft>(`
      SELECT coalesce(customer.legal_name, profile.business_name, studio.name) AS legal_name, customer.customer_type,
        profile.website_url, profile.business_address,
        coalesce(nullif(btrim(profile.address_line_1), ''), location.address_line_1) AS address_line_1,
        location.address_line_2,
        coalesce(nullif(btrim(profile.city), ''), location.city) AS city,
        coalesce(nullif(btrim(profile.region), ''), location.region) AS region,
        coalesce(nullif(btrim(profile.postal_code), ''), location.postal_code) AS postal_code,
        profile.contact_first_name,
        profile.contact_last_name,
        coalesce(nullif(btrim(profile.contact_email), ''), location.email) AS contact_email,
        coalesce(nullif(btrim(profile.contact_phone), ''), nullif(btrim(studio.public_phone), ''), location.phone) AS contact_phone,
        studio.public_phone,
        coalesce(profile.business_registration_type = 'EIN'
          AND profile.business_registration_number_encrypted IS NOT NULL, false) AS has_saved_ein
      FROM organizations studio
      LEFT JOIN legal_customers customer ON customer.organization_id = studio.id
      LEFT JOIN compliance_profiles profile ON profile.organization_id = studio.id
      LEFT JOIN LATERAL (
        SELECT address_line_1, address_line_2, city, region, postal_code, email, phone
        FROM studio_locations WHERE organization_id=studio.id AND is_primary AND active LIMIT 1
      ) location ON true
      WHERE studio.id = $1
    `, [organizationId]),
  ]);
  const draft = result.rows[0];
  if (!form || !draft) return null;

  const hosted = form.ready && form.hostedPoliciesReady && form.form?.mode === 'HOSTED';
  const base = appBaseUrl();
  const policies = studioPolicyUrls(form.organizationSlug, base);
  const website = draft.website_url?.trim() || studioWebsiteUrl(base, form.organizationSlug);
  let phone = draft.contact_phone?.trim() || draft.public_phone?.trim() || '';
  if (phone) {
    try { phone = normalizePhone(phone); } catch { /* Leave unrecognized values for the owner to review. */ }
  }
  return {
    fields: {
      BusinessName: draft.legal_name ?? '',
      BusinessWebsite: website,
      BusinessStreetAddress: draft.address_line_1 ?? draft.business_address ?? '',
      BusinessAddressLine2: draft.address_line_2 ?? '',
      BusinessCity: draft.city ?? '',
      BusinessStateProvinceRegion: draft.region ?? '',
      BusinessPostalCode: draft.postal_code ?? '',
      BusinessContactFirstName: draft.contact_first_name ?? '',
      BusinessContactLastName: draft.contact_last_name ?? '',
      BusinessContactEmail: draft.contact_email ?? '',
      BusinessContactPhone: phone,
      NotificationEmail: draft.contact_email ?? '',
      PrivacyPolicyUrl: hosted ? policies.privacy : '',
      TermsAndConditionsUrl: hosted ? policies.terms : '',
    },
    hostedVerificationAvailable: Boolean(
      hosted && tollFreeFields.shape.OptInImageUrls.safeParse([form.publicUrl]).success && form.form?.disclosureText === consentDisclosure(form.organizationName)
    ),
    needsVerificationWebsite: !tollFreeFields.shape.BusinessWebsite.safeParse(website).success,
    needsVerificationPhone: !tollFreeFields.shape.BusinessContactPhone.safeParse(phone).success,
    customerType: draft.customer_type,
    hasSavedEin: draft.has_saved_ein,
    optInFormUrl: hosted ? form.publicUrl : null,
    optInDisclosure: hosted ? form.form?.disclosureText : null,
  };
}

export async function readSavedStudioEin(organizationId: string) {
  const result = await pool.query<{ business_registration_number_encrypted: string }>(`
    SELECT business_registration_number_encrypted FROM compliance_profiles
    WHERE organization_id = $1 AND business_registration_type = 'EIN'
      AND business_registration_number_encrypted IS NOT NULL
  `, [organizationId]);
  const encrypted = result.rows[0]?.business_registration_number_encrypted;
  return encrypted ? decryptComplianceSecret(encrypted) : undefined;
}
