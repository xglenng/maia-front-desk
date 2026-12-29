import 'server-only';
import { pool } from '@db';
import { loadConsentForm } from '@/packages/consent/server';
import { requireStudioAccess } from '@/packages/billing/access.server';
import { decryptSecret, encryptSecret } from '@/packages/integrations/twilio';
import { createLegalCustomer, LegalCustomerConflict, resolveLegalCustomerAccount } from './legal-customer.server';
import { assertFirstAccountEnabled, createFirstLegalAccount } from './first-account.server';
import { twilioProvisionPreflight } from '@/packages/integrations/twilio-provision-preflight';
import { tollFreeInput } from './toll-free-input';
import { processTollFreeVerification } from './toll-free-verification.server';
import { z } from 'zod';
import { reservedStudioDetails, tollFreeReservation } from './toll-free-reservation';
import { provisionTollFreeNumber } from '@/packages/integrations/toll-free-provision.server';
import { loadStudioSmsPrefill, readSavedStudioEin } from './studio-sms-prefill.server';
import { isUsTollFreeNumber } from '@/packages/integrations/phone-number-type';


type Details = z.infer<typeof tollFreeInput>;
export const managedCustomerType = z.enum(['STUDIO', 'INDEPENDENT_BUSINESS']);
const confirmedSetup = z.object({ details: tollFreeInput, customerType: managedCustomerType, hostedAutoSubmit: z.literal(true).optional() });

async function existingAccountOrFirstAccount(organizationId: string) {
  try {
    return await resolveLegalCustomerAccount(organizationId);
  } catch (error) {
    if (!(error instanceof LegalCustomerConflict)) throw error;
  }
  assertFirstAccountEnabled();
  twilioProvisionPreflight({});
  const result = await pool.query<{ existing: boolean }>(`
    SELECT EXISTS(SELECT 1 FROM twilio_accounts WHERE organization_id=$1)
      OR EXISTS(SELECT 1 FROM twilio_account_creation_intents WHERE organization_id=$1)
      OR EXISTS(SELECT 1 FROM twilio_messaging_services WHERE organization_id=$1)
      OR EXISTS(SELECT 1 FROM phone_numbers WHERE organization_id=$1) AS existing
  `, [organizationId]);
  if (result.rows[0].existing) throw new LegalCustomerConflict('Existing Twilio setup needs review before Maia can continue.');
  return null;
}

export async function queueStudioNumberReservation(input: {
 organizationId: string; artistId: string; ownerId: string; details: z.infer<typeof tollFreeReservation>;
 autoSubmitVolume?: z.infer<typeof tollFreeInput.shape.MessageVolume>;
}) {
 await requireStudioAccess(input.organizationId);
 const existing = await getStudioSmsSetup(input.organizationId);
 if (existing) return existing.status;
 const binding = await existingAccountOrFirstAccount(input.organizationId);
 if (binding) {
  const {rows} = await pool.query<{legal_name:string}>('SELECT legal_name FROM legal_customers WHERE id=$1 AND organization_id=$2',
   [binding.legalCustomerId, input.organizationId]);
  if (rows[0]?.legal_name.trim().toLowerCase() !== input.details.BusinessName.trim().toLowerCase()) {
   throw new LegalCustomerConflict('Use the legal business name on your existing studio texting account.');
  }
 }
 const payload = encryptSecret(JSON.stringify({ mode: 'RESERVE_NUMBER', details: input.details, autoSubmitVolume:input.autoSubmitVolume }));
 const result = await pool.query<{status:string}>(`
   INSERT INTO studio_sms_setups (organization_id, artist_id, confirmed_by, details_encrypted)
   VALUES ($1,$2,$3,$4) ON CONFLICT (organization_id) DO NOTHING RETURNING status
 `, [input.organizationId, input.artistId, input.ownerId, payload]);
 return result.rows[0]?.status ?? (await getStudioSmsSetup(input.organizationId))?.status;
}

export async function loadReservedStudioDetails(organizationId: string, artistId: string) {
 const {rows} = await pool.query<{details_encrypted:string}>(`
   SELECT details_encrypted FROM studio_sms_setups
   WHERE organization_id=$1 AND artist_id=$2 AND status='NUMBER_ASSIGNED'
 `, [organizationId, artistId]);
 if (!rows[0]?.details_encrypted) return null;
 return reservedStudioDetails.parse(JSON.parse(decryptSecret(rows[0].details_encrypted))).details;
}

export async function queueStudioSmsSetup(input: { organizationId: string; artistId: string; ownerId: string; details: Details; customerType?: z.infer<typeof managedCustomerType> }) {
  await requireStudioAccess(input.organizationId);
  const existing = await getStudioSmsSetup(input.organizationId);
  if (existing && existing.status !== 'NUMBER_ASSIGNED') return existing.status;
  if (existing && existing.artist_id !== input.artistId) throw new LegalCustomerConflict('Use the provider assigned to the studio toll-free number.');
  const form = await loadConsentForm(input.organizationId, input.artistId);
  if (!form?.ready || !form.hostedPoliciesReady || form.form?.mode !== 'HOSTED') throw Error('Publish both studio policies and prepare the hosted SMS opt-in form first.');
  if (input.customerType) await existingAccountOrFirstAccount(input.organizationId);
  else await resolveLegalCustomerAccount(input.organizationId);
  const payload = input.customerType ? { details: input.details, customerType: input.customerType } : input.details;
  const result = await pool.query<{status: string}>(`
    INSERT INTO studio_sms_setups (organization_id, artist_id, confirmed_by, details_encrypted)
    VALUES ($1,$2,$3,$4)
    ON CONFLICT (organization_id) DO UPDATE
      SET status='QUEUED', details_encrypted=EXCLUDED.details_encrypted,
          confirmed_by=EXCLUDED.confirmed_by, next_check_at=now(), updated_at=now()
      WHERE studio_sms_setups.status='NUMBER_ASSIGNED' AND studio_sms_setups.artist_id=EXCLUDED.artist_id
    RETURNING status
  `, [input.organizationId, input.artistId, input.ownerId, encryptSecret(JSON.stringify(payload))]);
  return result.rows[0]?.status ?? (await getStudioSmsSetup(input.organizationId))?.status;
}

export async function getStudioSmsSetup(organizationId: string) {
  const result = await pool.query<{status: string; phone_number: string | null; artist_id: string}>(`
    SELECT setup.status, number.phone_number, setup.artist_id FROM studio_sms_setups setup
    LEFT JOIN phone_numbers number ON number.id=setup.phone_number_id AND number.organization_id=setup.organization_id
    WHERE setup.organization_id=$1
  `, [organizationId]);
  return result.rows[0] ?? null;
}

async function buildAutomaticVerification(organizationId: string, artistId: string, reservation: z.infer<typeof reservedStudioDetails>) {
  if (!reservation.autoSubmitVolume) return null;
  const saved = await loadStudioSmsPrefill(organizationId, artistId);
  if (!saved?.autoVerificationAvailable || !saved.optInFormUrl) return null;
  const ein = await readSavedStudioEin(organizationId);
  const details = reservation.details;
  const packet = tollFreeInput.safeParse({
    ...details,
    NotificationEmail: details.BusinessContactEmail,
    BusinessWebsite: saved.fields.BusinessWebsite,
    BusinessContactPhone: saved.fields.BusinessContactPhone,
    BusinessCountry: 'US',
    BusinessRegistrationNumber: ein,
    BusinessRegistrationAuthority: 'EIN',
    BusinessRegistrationCountry: 'US',
    UseCaseCategories: ['CUSTOMER_CARE','ACCOUNT_NOTIFICATIONS'],
    UseCaseSummary: 'The studio sends appointment updates and responds to client inquiries. Clients opt in via a separate, optional unchecked SMS checkbox on the studio’s public booking form.',
    ProductionMessageSample: `${details.BusinessName}: Thanks for getting in touch. We received your appointment request and will reply with next steps. Reply STOP to opt out or HELP for help.`,
    OptInImageUrls: [saved.optInFormUrl],
    OptInType: 'WEB_FORM',
    MessageVolume: reservation.autoSubmitVolume,
    PrivacyPolicyUrl: saved.fields.PrivacyPolicyUrl,
    TermsAndConditionsUrl: saved.fields.TermsAndConditionsUrl,
  });
  return packet.success ? {details:packet.data, customerType:'STUDIO', hostedAutoSubmit:true} : null;
}

export async function processStudioSmsSetups(onlyOrganizationId: string | null = null) {
  if (process.env.MAIA_STAGING_ISOLATED === '1' || process.env.TWILIO_PROVISION_MODE === 'mock' ||
      process.env.TWILIO_COMPLIANCE_MODE === 'mock') return 0;
  await pool.query(`
    UPDATE studio_sms_setups SET status='ACTION_REQUIRED', updated_at=now()
    WHERE status='PROCESSING' AND updated_at < now()-interval '15 minutes'
      AND ($1::uuid IS NULL OR organization_id=$1)
  `, [onlyOrganizationId]);
  const jobs = await pool.query<{organization_id:string; artist_id:string; confirmed_by:string; details_encrypted:string|null; idempotent_sync:boolean}>(`
    WITH next AS (
      SELECT organization_id, status FROM studio_sms_setups
      WHERE status IN ('QUEUED','PENDING_REVIEW') AND next_check_at <= now()
        AND ($1::uuid IS NULL OR organization_id=$1)
      ORDER BY next_check_at LIMIT 3 FOR UPDATE SKIP LOCKED
    )
    UPDATE studio_sms_setups setup SET status='PROCESSING',updated_at=now()
    FROM next WHERE setup.organization_id=next.organization_id
    RETURNING setup.organization_id,setup.artist_id,setup.confirmed_by,setup.details_encrypted,(next.status='PENDING_REVIEW') AS idempotent_sync
  `, [onlyOrganizationId]);
  await Promise.all(jobs.rows.map(async job => {
    const organizationId = job.organization_id;
    try {
      await requireStudioAccess(organizationId);
      const payload: unknown = job.idempotent_sync ? null : JSON.parse(decryptSecret(job.details_encrypted!));
      const reservation = reservedStudioDetails.safeParse(payload);
      if (reservation.success) {
        const owner = await pool.query("SELECT 1 FROM users WHERE id=$1 AND organization_id=$2 AND role='OWNER'", [job.confirmed_by, organizationId]);
        if (!owner.rowCount) throw new LegalCustomerConflict('The confirming owner no longer has access.');
        const existingNumber = await pool.query<{phone_number:string; provider:string}>(`
          SELECT phone_number, provider FROM phone_numbers
          WHERE organization_id=$1 AND artist_id=$2 AND is_primary
        `, [organizationId, job.artist_id]);
        if (existingNumber.rows.some(row => row.provider !== 'twilio' || !isUsTollFreeNumber(row.phone_number))) {
          throw new LegalCustomerConflict('This provider already has a different primary number.');
        }
        if (!await existingAccountOrFirstAccount(organizationId)) {
          const actor = { id: job.confirmed_by, organization_id: organizationId, role: 'OWNER' } as const;
          const customer = await createLegalCustomer(actor, { legalName: reservation.data.details.BusinessName, customerType: 'STUDIO' });
          await createFirstLegalAccount(actor, { legalCustomerId: customer.id, artistId: job.artist_id });
        }
        const provisioned = await provisionTollFreeNumber(new Request('http://localhost/api/twilio/provision', {
          method:'POST', body:JSON.stringify({ organizationId, artistId:job.artist_id, numberType:'TOLL_FREE' }),
        }));
        if (!provisioned.ok) throw Error('Toll-free assignment needs review.');
        const {phoneNumber} = await provisioned.json();
        if (!isUsTollFreeNumber(phoneNumber)) throw Error('Toll-free assignment needs review.');
        const automatic = await buildAutomaticVerification(organizationId, job.artist_id, reservation.data).catch(() => null);
        const assigned = await pool.query(`
          UPDATE studio_sms_setups setup SET status=$4, phone_number_id=number.id,
            details_encrypted=COALESCE($5,setup.details_encrypted), next_check_at=now(), updated_at=now()
          FROM phone_numbers number
          WHERE setup.organization_id=$1 AND setup.artist_id=$2 AND setup.status='PROCESSING'
            AND number.organization_id=setup.organization_id AND number.artist_id=setup.artist_id
            AND number.is_primary AND number.provider='twilio' AND number.phone_number=$3
        `, [organizationId, job.artist_id, phoneNumber, automatic ? 'QUEUED' : 'NUMBER_ASSIGNED', automatic ? encryptSecret(JSON.stringify(automatic)) : null]);
        if (!assigned.rowCount) throw Error('SMS sender mapping requires review.');
        return;
      }
      let details: Details | undefined;
      if (!job.idempotent_sync) {
        const managed = confirmedSetup.safeParse(payload);
        details = managed.success ? managed.data.details : tollFreeInput.parse(payload);
        if (managed.success && managed.data.hostedAutoSubmit) {
          const saved = await loadStudioSmsPrefill(organizationId, job.artist_id);
          if (!saved?.autoVerificationAvailable || saved.optInFormUrl !== details.OptInImageUrls[0]
            || saved.fields.PrivacyPolicyUrl !== details.PrivacyPolicyUrl
            || saved.fields.TermsAndConditionsUrl !== details.TermsAndConditionsUrl
            || saved.fields.BusinessWebsite !== details.BusinessWebsite
            || saved.fields.BusinessContactPhone !== details.BusinessContactPhone
            || await readSavedStudioEin(organizationId) !== details.BusinessRegistrationNumber) {
            const { BusinessName, BusinessContactFirstName, BusinessContactLastName, BusinessContactEmail,
              BusinessStreetAddress, BusinessCity, BusinessStateProvinceRegion, BusinessPostalCode, BusinessType } = details;
            const reservationDetails = { BusinessName, BusinessContactFirstName, BusinessContactLastName, BusinessContactEmail,
              BusinessStreetAddress, BusinessCity, BusinessStateProvinceRegion, BusinessPostalCode, BusinessType };
            await pool.query(`UPDATE studio_sms_setups SET status='NUMBER_ASSIGNED',details_encrypted=$2,updated_at=now()
              WHERE organization_id=$1 AND status='PROCESSING'`, [organizationId,
              encryptSecret(JSON.stringify({mode:'RESERVE_NUMBER',details:reservationDetails}))]);
            return;
          }
        }

        const owner = await pool.query("SELECT 1 FROM users WHERE id=$1 AND organization_id=$2 AND role='OWNER'", [job.confirmed_by, organizationId]);
        if (!owner.rowCount) throw new LegalCustomerConflict('The confirming owner no longer has access.');
        if (managed.success && !await existingAccountOrFirstAccount(organizationId)) {
          const actor = { id: job.confirmed_by, organization_id: organizationId, role: 'OWNER' } as const;
          const customer = await createLegalCustomer(actor, { legalName: details.BusinessName, customerType: managed.data.customerType });
          await createFirstLegalAccount(actor, { legalCustomerId: customer.id, artistId: job.artist_id });
        }
      }
      const form = await loadConsentForm(organizationId, job.artist_id);
      if (!form?.ready || !form.hostedPoliciesReady || form.form?.mode !== 'HOSTED') throw Error('Public consent setup needs review.');
      const response = await processTollFreeVerification(new Request('http://localhost/api/twilio/toll-free', {
        method: 'POST',
        body: JSON.stringify({ organizationId, artistId: job.artist_id, action: job.idempotent_sync ? 'SYNC' : 'SET_UP', details, confirmed: true }),
      }));
      if (!response.ok) throw Error('Twilio setup needs review.');
      const {status,phoneNumber} = await response.json();
      const next = status === 'APPROVED' ? 'APPROVED' : status === 'TOLL_FREE_PENDING' ? 'PENDING_REVIEW' : 'ACTION_REQUIRED';
      const updated = await pool.query(`
        UPDATE studio_sms_setups setup SET status=$2, phone_number_id=number.id, details_encrypted=NULL,
          next_check_at=now()+interval '5 minutes',updated_at=now()
        FROM phone_numbers number
        WHERE setup.organization_id=$1 AND setup.status='PROCESSING' AND number.organization_id=setup.organization_id
          AND number.artist_id=setup.artist_id AND number.phone_number=$3 AND number.is_primary AND number.provider='twilio'
      `, [organizationId,next,phoneNumber]);
      if (!updated.rowCount) throw Error('SMS sender mapping requires review.');
    } catch {
      await pool.query(`
        UPDATE studio_sms_setups SET status='ACTION_REQUIRED',details_encrypted=NULL,updated_at=now()
        WHERE organization_id=$1 AND status='PROCESSING'
      `, [organizationId]);
    }
  }));
  return jobs.rowCount ?? 0;
}
