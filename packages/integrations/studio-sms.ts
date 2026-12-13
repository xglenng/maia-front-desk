import {requireStudioEmailVerified} from '@/packages/auth/email-verification.server';
import {hasInvoiceSmsPermission} from '@/packages/invoices/sms-permission.server';
import { and, eq, sql } from "drizzle-orm";
import { db } from "@db/index";
import { clients, phoneNumbers, twilioAccounts } from "@db/schema";
import { decryptSecret, sendSms } from "./twilio";
import { hasScopedSmsConsent } from "@/packages/consent/server";
import { maySendStudioSms } from "./studio-sms-policy";

export class StudioSmsUnavailableError extends Error {
  constructor(message: string, public readonly code: 'SMS_CONSENT_MISSING' | 'ARTIST_SMS_UNAVAILABLE' = 'ARTIST_SMS_UNAVAILABLE') {
    super(message);
  }
}

async function studioSmsSender(input: { organizationId: string; artistId: string; allowCustomerCareReply?: boolean; useAssignedNumber?: boolean }) {
  await requireStudioEmailVerified(input.organizationId);
  const [number] = await db.select().from(phoneNumbers).where(and(
    eq(phoneNumbers.organizationId, input.organizationId),
    eq(phoneNumbers.artistId, input.artistId),
    eq(phoneNumbers.isPrimary, true),
    eq(phoneNumbers.active, true),
    ...(input.useAssignedNumber ? [eq(phoneNumbers.provider, "twilio")] : []),
  )).limit(1);
  if (!number) throw new StudioSmsUnavailableError("The artist's primary Twilio SMS number is not active.");
  if (!input.allowCustomerCareReply && !maySendStudioSms(number.complianceStatus)) throw new StudioSmsUnavailableError("The artist's primary SMS number is not approved for messaging in this environment.");
  const [account] = number.twilioAccountId ? await db.select().from(twilioAccounts).where(and(
    eq(twilioAccounts.id, number.twilioAccountId), eq(twilioAccounts.organizationId, input.organizationId), ...(input.useAssignedNumber ? [sql`(${twilioAccounts.artistId} = ${input.artistId} OR EXISTS(SELECT 1 FROM legal_customer_accounts lca WHERE lca.organization_id=${input.organizationId} AND lca.twilio_account_id=${twilioAccounts.id}))`] : []), eq(twilioAccounts.status, "ACTIVE"),
  )) : [];
  if (input.useAssignedNumber && number.twilioAccountId && !account) throw new StudioSmsUnavailableError("The artist's Twilio account is not active.");
  const accountSid = account?.accountSid || process.env.TWILIO_ACCOUNT_SID;
  let authToken: string | undefined;
  if (account) {
    try {
      authToken = decryptSecret(account.authTokenEncrypted);
    } catch {
      console.error("Artist SMS credentials could not be decrypted.");
      throw new StudioSmsUnavailableError("The artist's Twilio credentials are unavailable.");
    }
  } else {
    authToken = process.env.TWILIO_AUTH_TOKEN;
  }
  if (!accountSid || !authToken) throw new StudioSmsUnavailableError("Twilio is not configured for this artist.");
  return { number, accountSid, authToken };
}

export async function assertStudioSmsReady(input: { organizationId: string; artistId: string; clientId: string; phone: string; invoiceId?: string }) {
  if (!await hasScopedSmsConsent(input) && !(input.invoiceId&&await hasInvoiceSmsPermission({...input,invoiceId:input.invoiceId}))) throw new StudioSmsUnavailableError("The client has no current SMS consent for this artist.", 'SMS_CONSENT_MISSING');
  await studioSmsSender({ ...input, useAssignedNumber: true });
}

export async function sendStudioSms(input: { organizationId: string; artistId: string; to: string; body: string; allowCustomerCareReply?: boolean; useAssignedNumber?: boolean; invoiceId?:string }) {
  const [client] = await db.select({ id: clients.id, smsOptIn: clients.smsOptIn, smsConsentStatus: clients.smsConsentStatus }).from(clients).where(and(
    eq(clients.organizationId, input.organizationId),
    eq(clients.phone, input.to),
  )).limit(1);
  const scope=client?{organizationId:input.organizationId,artistId:input.artistId,clientId:client.id,phone:input.to}:null;
  const permitted=scope&&client?.smsConsentStatus!=='OPTED_OUT'&&(await hasScopedSmsConsent(scope)||(input.invoiceId&&await hasInvoiceSmsPermission({...scope,invoiceId:input.invoiceId})));
  if(!permitted)throw new StudioSmsUnavailableError('The client has no current SMS permission for this message.','SMS_CONSENT_MISSING');
  const { number, accountSid, authToken } = await studioSmsSender(input.invoiceId?{...input,useAssignedNumber:true,allowCustomerCareReply:false}:input);
  const result = await sendSms({
    to: input.to, body: input.body, accountSid, authToken,
    ...(number.twilioMessagingServiceSid ? { messagingServiceSid: number.twilioMessagingServiceSid, ...(input.useAssignedNumber ? { from: number.phoneNumber } : {}) } : { from: number.phoneNumber }),
  });
  return { ...result, studioPhone: number.phoneNumber };
}
