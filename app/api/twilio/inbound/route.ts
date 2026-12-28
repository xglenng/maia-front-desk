import {sharedSmsArtist} from '@/packages/integrations/studio-sms-routing';
import {isSharedSmsNumber,sharedSmsConversationArtists} from '@/packages/integrations/studio-sms-routing.server';
import {studioAccess} from '@/packages/billing/access.server';
import { reopenAfterClientMessage } from '@/packages/inbox/inbound-reopen.server';
import { incomingTwilioAttachments, type TwilioAttachment } from '@/packages/inbox/twilio-media-policy';
import { finalizeQuoteHandoff } from '@/packages/inbox/quote-handoff.server';
import { resolveVerifiedChannelMaiaAgentContext } from '@/packages/ai/src/context.server';
import { runMaiaAgent } from '@/packages/ai/src/agent.server';
import { autoReplyStillAllowed } from '@/packages/inbox/drafts.server';
import { NextRequest, NextResponse } from 'next/server';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db } from '@db';
import { artistConsentForms, artists, clients, complianceProfiles, conversations, legalDocuments, messages, organizations, phoneNumbers, twilioAccounts } from '@db/schema';
import { decryptSecret, sendSms, twilioMessageStatusCallbackUrl, validateTwilioSignature } from '@integrations/twilio';
import { grantVerifiedInboundConsent, hasScopedSmsConsent, hasStudioSmsOptOutHistory, revokeStudioSmsConsent } from '@/packages/consent/server';
import { shouldRunAi } from '@/packages/inbox/state';
import { appBaseUrl, formOptInUrl, helpResponse, inboundConfirmationRequest, inboundConsentDecision, inboundOnlyConsentState, inboundSubscriptionConfirmation, isConsentFormReady, isPendingYesConfirmation, optOutConfirmation, pendingSmsConfirmationMatches, smsKeywordAction } from '@/packages/consent';
import { isInboundPhoneRoutable } from '@integrations/twilio-routing';
import { aiResponseDelaySeconds } from '@/packages/automations/policy';
import { cancelUndeliveredAiResponses, enqueueAiResponse } from '@/packages/automations/queue.server';

async function parseForm(request: NextRequest) {
  const form = await request.formData();
  const params: Record<string, string> = {};
  for (const [key, value] of form.entries()) if (typeof value === 'string') params[key] = value;
  return params;
}

const xmlResponse = () => new NextResponse('<Response></Response>', { headers: { 'Content-Type': 'text/xml' } });

function maskedPhone(value?: string) {
  const digits = value?.replace(/\D/g, '') || '';
  return digits.length > 4 ? `***${digits.slice(-4)}` : digits ? '***' : undefined;
}

function maskedAccountSid(value?: string) {
  return value ? `${value.slice(0, 2)}***${value.slice(-4)}` : undefined;
}

function logInbound(step: string, details: Record<string, unknown> = {}) {
  console.info(JSON.stringify({ event: 'twilio_inbound', step, ...details }));
}

async function sendInboundReply(to: string, from: string, body: string, account: { accountSid: string; authToken?: string } | undefined, replyType: string, messagingServiceSid?: string | null, localMessageId?: string) {
  logInbound('outbound_reply_attempted', { replyType, to: maskedPhone(to), from: maskedPhone(from) });
  try {
    const sent = await sendSms({ to, body, accountSid: account?.accountSid, authToken: account?.authToken, statusCallback: twilioMessageStatusCallbackUrl(localMessageId), ...(messagingServiceSid ? { messagingServiceSid } : { from }) });
    logInbound('outbound_reply_succeeded', { replyType, to: maskedPhone(to), from: maskedPhone(from), status: sent.status });
    return sent;
  } catch (error) {
    logInbound('outbound_reply_failed', { replyType, to: maskedPhone(to), from: maskedPhone(from), errorType: error instanceof Error ? error.name : 'UnknownError' });
    throw error;
  }
}

async function recordOutbound(conversationId: string, to: string, from: string, body: string, account: { accountSid: string; authToken?: string } | undefined, replyType = 'keyword_response', messagingServiceSid?: string | null) {
  const [message] = await db.insert(messages).values({ conversationId, senderType: 'SYSTEM', role: 'assistant', content: body, metadata: { provider: 'twilio', studioPhone: from, apiStatus: 'submitting' } }).returning({ id: messages.id });
  try {
    const sent = await sendInboundReply(to, from, body, account, replyType, messagingServiceSid, message.id);
    await db.update(messages).set({
      externalMessageId: sent.sid,
      metadata: sql`COALESCE(${messages.metadata}, '{}'::jsonb) || jsonb_build_object('provider'::text, 'twilio'::text, 'studioPhone'::text, ${from}::text, 'apiStatus'::text, ${sent.status}::text)`,
    }).where(eq(messages.id, message.id));
  } catch (error) {
    await db.update(messages).set({ metadata: sql`COALESCE(${messages.metadata}, '{}'::jsonb) || jsonb_build_object('apiStatus'::text, 'failed'::text)` }).where(eq(messages.id, message.id));
    throw error;
  }
}

async function recordInbound(conversationId: string, text: string, messageSid: string | undefined, studioPhone: string, now: Date, attachments: TwilioAttachment[] = []) {
  const [message] = await db.insert(messages).values({ conversationId, senderType: 'CLIENT', role: 'user', content: text, externalMessageId: messageSid, metadata: { provider: 'twilio', studioPhone, attachments } }).returning({ id: messages.id });
  const [conversation] = await db.update(conversations).set({ unreadCount: sql`${conversations.unreadCount} + 1`, inboundVersion: sql`${conversations.inboundVersion} + 1`, lastInboundAt: now, lastMessageAt: now, updatedAt: now }).where(eq(conversations.id, conversationId)).returning({ inboundVersion: conversations.inboundVersion });
  return { messageId: message.id, inboundVersion: conversation.inboundVersion };
}

async function pendingConfirmation(conversationId: string) {
  const [message] = await db.select().from(messages).where(and(
    eq(messages.conversationId, conversationId),
    sql`${messages.metadata}->'consentConfirmation'->>'status' = 'PENDING'`
  )).orderBy(desc(messages.createdAt)).limit(1);
  const metadata = message?.metadata && typeof message.metadata === 'object' ? message.metadata as Record<string, unknown> : {};
  return { message, confirmation: metadata.consentConfirmation };
}

async function loadConsentSurface(organizationId: string, artistId: string) {
  const [surface] = await db.select({ form: artistConsentForms, organization: organizations })
    .from(artistConsentForms)
    .innerJoin(organizations, eq(artistConsentForms.organizationId, organizations.id))
    .where(and(eq(artistConsentForms.organizationId, organizationId), eq(artistConsentForms.artistId, artistId)))
    .limit(1);
  return surface;
}

async function recordInboundConsent(input: {
  organizationId: string; artistId: string; clientId: string; phone: string; studioPhone: string;
  messageSid?: string; form: typeof artistConsentForms.$inferSelect; organizationSlug: string;
  keyword: string; source: string; disclosureText: string;
}) {
  const documents = await db.select().from(legalDocuments)
    .where(and(eq(legalDocuments.organizationId, input.organizationId), eq(legalDocuments.status, 'PUBLISHED')))
    .orderBy(desc(legalDocuments.version));
  const privacy = documents.find(document => document.type === 'PRIVACY');
  const terms = documents.find(document => document.type === 'TERMS');
  const publicOrigin = appBaseUrl();
  const sourceUrl = formOptInUrl(input.form, publicOrigin, input.organizationSlug);
  await grantVerifiedInboundConsent({
    organizationId: input.organizationId, artistId: input.artistId, clientId: input.clientId,
    consentFormId: input.form.id, phone: input.phone, consented: true, source: input.source,
    sourceUrl, disclosureText: input.disclosureText, disclosureVersion: input.form.disclosureVersion,
    privacyPolicyUrl: `${publicOrigin}/legal/${input.organizationSlug}/privacy`,
    termsUrl: `${publicOrigin}/legal/${input.organizationSlug}/terms`,
    privacyDocumentVersion: privacy?.version, termsDocumentVersion: terms?.version,
    externalSubmissionId: input.messageSid || null,
    metadata: { provider: 'twilio', studioPhone: input.studioPhone, affirmativeKeyword: input.keyword, verification: 'SIGNED_INBOUND' }
  });
}

export async function POST(request: NextRequest) {
  const params = await parseForm(request);
  const from = params.From?.trim();
  const to = params.To?.trim();
  const attachments = incomingTwilioAttachments(params);
  const text = params.Body?.trim() || (attachments.length ? '[Reference attachment received]' : '');
  logInbound('webhook_received', { from: maskedPhone(from), to: maskedPhone(to), hasBody: Boolean(text), messageSidPresent: Boolean(params.MessageSid) });
  if (!from || !to || !text || !params.MessageSid) {
    logInbound('webhook_rejected', { reason: 'missing_required_fields', from: maskedPhone(from), to: maskedPhone(to) });
    return new NextResponse('Missing From, To, Body, or MessageSid', { status: 400 });
  }

  const [mapping] = await db.select({ number: phoneNumbers, artist: artists }).from(phoneNumbers)
    .innerJoin(artists, and(eq(artists.id, phoneNumbers.artistId), eq(artists.organizationId, phoneNumbers.organizationId)))
    .innerJoin(organizations, eq(organizations.id, phoneNumbers.organizationId))
    .where(and(eq(phoneNumbers.phoneNumber, to), eq(phoneNumbers.provider, 'twilio')))
    .limit(1);
  if (!mapping) {
    logInbound('destination_unmapped', { to: maskedPhone(to) });
    return new NextResponse('No artist is mapped to this Twilio number', { status: 422 });
  }
  const { number, artist } = mapping;
  if (!isInboundPhoneRoutable({ provider: number.provider, organizationId: number.organizationId, artistId: number.artistId, lifecycleRole: number.lifecycleRole, retireAfter: number.retireAfter })) {
    logInbound('destination_not_routable', { to: maskedPhone(to), lifecycleRole: number.lifecycleRole, active: number.active });
    return new NextResponse('This Twilio number is retired or not eligible for inbound routing', { status: 422 });
  }
  logInbound('destination_mapped', { to: maskedPhone(to), lifecycleRole: number.lifecycleRole, active: number.active, complianceStatus: number.complianceStatus });
  const [account] = number.twilioAccountId ? await db.select().from(twilioAccounts).where(and(eq(twilioAccounts.id, number.twilioAccountId), eq(twilioAccounts.organizationId, number.organizationId))) : [];
  const authToken = account ? decryptSecret(account.authTokenEncrypted) : process.env.TWILIO_AUTH_TOKEN;
  if (process.env.NODE_ENV === 'production' || process.env.TWILIO_VALIDATE_SIGNATURE !== 'false') {
    const signature = request.headers.get('x-twilio-signature');
    const publicUrl = process.env.TWILIO_WEBHOOK_BASE_URL ? `${process.env.TWILIO_WEBHOOK_BASE_URL.replace(/\/$/, '')}/api/twilio/inbound` : (process.env.TWILIO_WEBHOOK_URL || `${process.env.NEXT_PUBLIC_APP_URL}/api/twilio/inbound`);
    const signaturePresent = Boolean(signature);
    const signatureValid = Boolean(signature && validateTwilioSignature({ signature, url: publicUrl, params, authToken, accountSid: account?.accountSid || process.env.TWILIO_ACCOUNT_SID }));
    logInbound('signature_validation', {
      signaturePresent,
      signatureValid,
      validationUrl: publicUrl,
      credentialSource: account ? 'subaccount' : 'parent',
      accountSid: maskedAccountSid(account?.accountSid || process.env.TWILIO_ACCOUNT_SID),
    });
    if (!signatureValid) {
      logInbound('webhook_rejected', { reason: 'invalid_twilio_signature', to: maskedPhone(to) });
      return new NextResponse('Invalid Twilio signature', { status: 403 });
    }
  }

  // Twilio retries webhooks that time out. A MessageSid must only be stored and
  // answered once, otherwise a retry can create duplicate client/AI messages.
  if (params.MessageSid) {
    const [duplicate] = await db.select({ id: messages.id }).from(messages).where(eq(messages.externalMessageId, params.MessageSid)).limit(1);
    if (duplicate) {
      logInbound('webhook_rejected', { reason: 'duplicate_message_sid', to: maskedPhone(to), messageSidPresent: true });
      return new NextResponse('<Response></Response>', { headers: { 'Content-Type': 'text/xml' } });
    }
  }

  const [profile] = await db.select().from(complianceProfiles).where(eq(complianceProfiles.organizationId, number.organizationId)).limit(1);

  let [client] = await db.select().from(clients).where(and(eq(clients.organizationId, number.organizationId), eq(clients.phone, from))).limit(1);
  if (!client) {
    [client] = await db.insert(clients).values({ organizationId: number.organizationId, firstName: params.ProfileName?.split(' ')[0] || 'SMS', lastName: params.ProfileName?.split(' ').slice(1).join(' ') || null, phone: from, ...inboundOnlyConsentState() }).returning();
  }
  const action = smsKeywordAction(text);
  const shared = await isSharedSmsNumber(number.organizationId, number.id);
  const routing = shared
    ? sharedSmsArtist(await sharedSmsConversationArtists(number.organizationId, client.id, to), number.artistId)
    : { artistId: number.artistId, needsReview: false };
  const {artistId} = routing;
  const reviewKey = "studio-sms-review";
  const surface = await loadConsentSurface(number.organizationId, artistId);
  const [conversation] = await db.select().from(conversations).where(and(
    eq(conversations.organizationId, number.organizationId), eq(conversations.artistId, artistId),
    eq(conversations.clientId, client.id), eq(conversations.channel, 'SMS'),
    ...(shared ? [
      eq(conversations.status, 'OPEN'),
      routing.needsReview ? eq(conversations.externalParticipantId, reviewKey)
        : sql`${conversations.externalParticipantId} IS DISTINCT FROM ${reviewKey}`,
    ] : []),
  )).orderBy(sql`${conversations.lastMessageAt} DESC NULLS LAST`, desc(conversations.createdAt)).limit(1);
  let conv = conversation ?? (await db.insert(conversations).values({
    organizationId: number.organizationId, artistId, clientId: client.id, channel: 'SMS', status: 'OPEN',
    aiEnabled: !routing.needsReview, externalParticipantId: routing.needsReview ? reviewKey : null, lastMessageAt: new Date(),
  }).returning())[0];
  if (routing.needsReview && action !== 'STOP' && action !== 'HELP') {
    await recordInbound(conv.id, text, params.MessageSid, to, new Date(), attachments);
    return xmlResponse();
  }
  logInbound('keyword_branch_selected', { branch: action || 'NON_KEYWORD', to: maskedPhone(to) });
  const upper = text.toUpperCase();
  const now = new Date();
  const twilioHandledKeyword = (params.OptOutType || '').trim().toUpperCase();
  const consentSurfaceReady = Boolean(surface?.form && isConsentFormReady(surface.form));
  const scopedOptedIn = await hasScopedSmsConsent({ organizationId: number.organizationId, artistId, clientId: client.id, phone: from });
  const scopedOptedOut = client.smsConsentStatus === 'OPTED_OUT' || (!scopedOptedIn && await hasStudioSmsOptOutHistory({ organizationId: number.organizationId, clientId: client.id }));
  const startDecision = inboundConsentDecision({ action, mode: surface?.form.mode || 'HOSTED', optedIn: scopedOptedIn, optedOut: scopedOptedOut, pendingConfirmation: false, consentSurfaceReady });
  if (!client.smsOptIn && client.smsConsentStatus !== 'OPTED_OUT' && client.smsConsentStatus !== 'INBOUND_ONLY') {
    [client] = await db.update(clients).set({ smsConsentStatus: 'INBOUND_ONLY', updatedAt: now }).where(eq(clients.id, client.id)).returning();
  }

  if (action === 'STOP') {
    await recordInbound(conv.id, text, params.MessageSid, to, now, attachments);
    if (shared) {
      const threads = await db.select({id: conversations.id}).from(conversations).where(and(
        eq(conversations.organizationId, number.organizationId), eq(conversations.clientId, client.id), eq(conversations.channel, 'SMS'),
      ));
      await Promise.all(threads.map(thread => cancelUndeliveredAiResponses(thread.id, 'SMS_OPT_OUT')));
    } else await cancelUndeliveredAiResponses(conv.id, 'SMS_OPT_OUT');
    conv = { ...conv, lastInboundAt: now, lastMessageAt: now };
    await revokeStudioSmsConsent({ organizationId: number.organizationId, clientId: client.id, phone: from });
    const pending = await pendingConfirmation(conv.id);
    if (pending.message) {
      const metadata = pending.message.metadata && typeof pending.message.metadata === 'object' ? pending.message.metadata as Record<string, unknown> : {};
      const confirmation = metadata.consentConfirmation && typeof metadata.consentConfirmation === 'object' ? metadata.consentConfirmation as Record<string, unknown> : {};
      await db.update(messages).set({ metadata: { ...metadata, consentConfirmation: { ...confirmation, status: 'CANCELLED' } } }).where(eq(messages.id, pending.message.id));
    }
    if((await studioAccess(number.organizationId)).state!=='ready')return xmlResponse();
    // Twilio is expected to send its configured opt-out reply when it supplies OptOutType; Maia replies only when Twilio did not.
    if (twilioHandledKeyword !== 'STOP') await recordOutbound(conv.id, from, to, surface?.organization.name ? optOutConfirmation(surface.organization.name) : 'You have been opted out of SMS messages. Reply START to opt back in.', account ? { accountSid: account.accountSid, authToken } : undefined, 'STOP', number.twilioMessagingServiceSid);
    return xmlResponse();
  }
  if (action === 'HELP') {
    await recordInbound(conv.id, text, params.MessageSid, to, now, attachments);
    conv = { ...conv, lastInboundAt: now, lastMessageAt: now };
    const body = helpResponse(surface?.organization.name || artist.displayName, { email: profile?.contactEmail, website: profile?.websiteUrl, phone: profile?.contactPhone || number.phoneNumber });
    // Maia owns HELP so the reply always contains this tenant's real support contact.
    // Configure Twilio's automatic HELP reply off (or identically) to prevent a duplicate.
    await recordOutbound(conv.id, from, to, body, account ? { accountSid: account.accountSid, authToken } : undefined, 'HELP', number.twilioMessagingServiceSid);
    return xmlResponse();
  }

  if (action === 'START' && startDecision === 'START' && surface?.form) {
    await recordInbound(conv.id, text, params.MessageSid, to, now, attachments);
    conv = { ...conv, lastInboundAt: now, lastMessageAt: now };
    const pending = await pendingConfirmation(conv.id);
    if (pending.message) {
      const metadata = pending.message.metadata && typeof pending.message.metadata === 'object' ? pending.message.metadata as Record<string, unknown> : {};
      const confirmation = metadata.consentConfirmation && typeof metadata.consentConfirmation === 'object' ? metadata.consentConfirmation as Record<string, unknown> : {};
      await db.update(messages).set({ metadata: { ...metadata, consentConfirmation: { ...confirmation, status: 'CANCELLED' } } }).where(eq(messages.id, pending.message.id));
    }
    if (surface?.form && isConsentFormReady(surface.form)) {
      await recordInboundConsent({ organizationId: number.organizationId, artistId, clientId: client.id, phone: from, studioPhone: to, messageSid: params.MessageSid, form: surface.form, organizationSlug: surface.organization.slug, keyword: upper, source: 'INBOUND_KEYWORD', disclosureText: inboundSubscriptionConfirmation(surface.organization.name) });
    }
    if (twilioHandledKeyword !== 'START') await recordOutbound(conv.id, from, to, inboundSubscriptionConfirmation(surface?.organization.name || artist.displayName), account ? { accountSid: account.accountSid, authToken } : undefined, 'START', number.twilioMessagingServiceSid);
    return xmlResponse();
  }
  if (action === 'START') {
    await recordInbound(conv.id, text, params.MessageSid, to, now, attachments);
    if (twilioHandledKeyword !== 'START') await recordOutbound(conv.id, from, to, `${surface?.organization.name || artist.displayName}: SMS opt-in could not be recorded. Please contact the studio for a verified consent option.`, account ? { accountSid: account.accountSid, authToken } : undefined, 'START_REJECTED', number.twilioMessagingServiceSid);
    return xmlResponse();
  }

  // Existing consent means YES can be an appointment agreement, not an opt-in flow.
  if (action === 'YES' && !scopedOptedIn) {
    const pending = surface?.form.mode === 'INBOUND_SMS_CONFIRMATION' && isConsentFormReady(surface.form)
      ? await pendingConfirmation(conv.id)
      : { message: undefined, confirmation: undefined };
    const scope = surface?.form ? {
      organizationId: number.organizationId, artistId, clientId: client.id,
      consentFormId: surface.form.id, phone: from, studioPhone: to
    } : null;
    const validPending = Boolean(scope && pendingSmsConfirmationMatches(pending.confirmation, scope));
    const pendingYes = isPendingYesConfirmation(action, validPending);
    const yesDecision = inboundConsentDecision({ action, mode: surface?.form.mode || 'HOSTED', optedIn: scopedOptedIn, optedOut: scopedOptedOut, pendingConfirmation: validPending, consentSurfaceReady });

    await recordInbound(conv.id, text, params.MessageSid, to, now, attachments);
    conv = { ...conv, lastInboundAt: now, lastMessageAt: now };
    if (yesDecision === 'CONFIRM_YES' && pendingYes && pending.message && surface?.form) {
      const metadata = pending.message.metadata && typeof pending.message.metadata === 'object' ? pending.message.metadata as Record<string, unknown> : {};
      const confirmation = metadata.consentConfirmation && typeof metadata.consentConfirmation === 'object' ? metadata.consentConfirmation as Record<string, unknown> : {};
      await db.update(messages).set({ metadata: { ...metadata, consentConfirmation: { ...confirmation, status: 'CONFIRMED', confirmedAt: now.toISOString() } } }).where(eq(messages.id, pending.message.id));
      await recordInboundConsent({ organizationId: number.organizationId, artistId, clientId: client.id, phone: from, studioPhone: to, messageSid: params.MessageSid, form: surface.form, organizationSlug: surface.organization.slug, keyword: upper, source: 'INBOUND_SMS_CONFIRMATION', disclosureText: pending.message.content });
      await recordOutbound(conv.id, from, to, inboundSubscriptionConfirmation(surface.organization.name), account ? { accountSid: account.accountSid, authToken } : undefined, 'YES_CONFIRMED', number.twilioMessagingServiceSid);
    } else if (!client.smsOptIn && client.smsConsentStatus !== 'OPTED_OUT') {
      await recordOutbound(conv.id, from, to, `${surface?.organization.name || artist.displayName}: No SMS confirmation is pending. Send your question or text START to opt in.`, account ? { accountSid: account.accountSid, authToken } : undefined, 'YES_REJECTED', number.twilioMessagingServiceSid);
    }
    return xmlResponse();
  }

  const latestInbound = await recordInbound(conv.id, text, params.MessageSid, to, now, attachments);
  conv = { ...conv, lastInboundAt: now, lastMessageAt: now };
  const pending = surface?.form.mode === 'INBOUND_SMS_CONFIRMATION' && isConsentFormReady(surface.form)
    ? await pendingConfirmation(conv.id)
    : { message: undefined, confirmation: undefined };
  const scope = surface?.form ? { organizationId: number.organizationId, artistId, clientId: client.id, consentFormId: surface.form.id, phone: from, studioPhone: to } : null;
  const validPending = Boolean(scope && pendingSmsConfirmationMatches(pending.confirmation, scope));
  const decision = inboundConsentDecision({ action, mode: surface?.form.mode || 'HOSTED', optedIn: scopedOptedIn, optedOut: scopedOptedOut, pendingConfirmation: validPending, consentSurfaceReady });
  if (decision === 'SUPPRESS') return xmlResponse();

  if (decision === 'REQUEST_YES' && surface?.form.mode === 'INBOUND_SMS_CONFIRMATION' && isConsentFormReady(surface.form) && !scopedOptedIn) {

    const confirmationRequest = inboundConfirmationRequest(surface.organization.name);
    const confirmationState = {
      status: 'PENDING', organizationId: number.organizationId, artistId,
      clientId: client.id, consentFormId: surface.form.id, phone: from, studioPhone: to,
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()
    };
    const [pendingMessage] = await db.insert(messages).values({
      conversationId: conv.id, senderType: 'SYSTEM', role: 'assistant', content: confirmationRequest,
      metadata: { provider: 'twilio', studioPhone: to, consentConfirmation: confirmationState }
    }).returning();
    try {
      const sent = await sendInboundReply(from, to, confirmationRequest, account ? { accountSid: account.accountSid, authToken } : undefined, 'YES_REQUEST', number.twilioMessagingServiceSid, pendingMessage.id);
      await db.update(messages).set({
        externalMessageId: sent.sid,
        metadata: sql`COALESCE(${messages.metadata}, '{}'::jsonb) || jsonb_build_object('apiStatus'::text, ${sent.status}::text)`,
      }).where(eq(messages.id, pendingMessage.id));
    } catch (error) {
      const metadata = pendingMessage.metadata && typeof pendingMessage.metadata === 'object' ? pendingMessage.metadata as Record<string, unknown> : {};
      await db.update(messages).set({ metadata: { ...metadata, consentConfirmation: { ...confirmationState, status: 'FAILED' } } }).where(eq(messages.id, pendingMessage.id));
      throw error;
    }
    return xmlResponse();
  }
  if (decision === 'WAIT_FOR_YES') return xmlResponse();

  conv = await reopenAfterClientMessage(number.organizationId, conv.id, latestInbound.messageId) ?? conv;
  if (!shouldRunAi(conv)) return xmlResponse();
  const delaySeconds = aiResponseDelaySeconds('SMS', artist);
  if (delaySeconds > 0) {
    await enqueueAiResponse({ organizationId: number.organizationId, artistId, clientId: client.id, conversationId: conv.id, channel: 'SMS', latestInboundMessageId: latestInbound.messageId, latestInboundVersion: latestInbound.inboundVersion, delaySeconds, now });
    return xmlResponse();
  }
  const { context } = await resolveVerifiedChannelMaiaAgentContext({ organizationId: number.organizationId, artistId, clientId: client.id, conversationId: conv.id }, 'SMS');
  const aiData = await runMaiaAgent(context, { message: text, messageAlreadyStored: true });
  if ('error' in aiData && (aiData.mode === 'HUMAN' || aiData.mode === 'CLOSED')) return new NextResponse('<Response></Response>', { headers: { 'Content-Type': 'text/xml' } });
  if ('error' in aiData || !aiData.reply) return new NextResponse('AI processing failed', { status: 500 });
  if (aiData.draft) return xmlResponse();
  if (!await autoReplyStillAllowed(context)) return xmlResponse();
  if (await hasScopedSmsConsent({ organizationId: number.organizationId, artistId, clientId: client.id, phone: from }) ||
      (!scopedOptedOut && !await hasStudioSmsOptOutHistory({ organizationId: number.organizationId, clientId: client.id }))) {
    const sent = await sendInboundReply(from, to, aiData.reply, account ? { accountSid: account.accountSid, authToken } : undefined, 'AI_REPLY', number.twilioMessagingServiceSid, aiData.messageId);
    if (aiData.messageId) await db.update(messages).set({
      externalMessageId: sent.sid,
      metadata: sql`COALESCE(${messages.metadata}, '{}'::jsonb) || jsonb_build_object('provider'::text, 'twilio'::text, 'studioPhone'::text, ${to}::text, 'apiStatus'::text, ${sent.status}::text)`,
    }).where(eq(messages.id, aiData.messageId));
    await finalizeQuoteHandoff(number.organizationId, conv.id, aiData.messageId);
  }
  return new NextResponse('<Response></Response>', { headers: { 'Content-Type': 'text/xml' } });
}
