import {resolveArtistSmsNumber} from '@/packages/integrations/studio-sms-routing.server';
import { approvedEstimateReply } from '@/packages/ai/src/reply-format';
import { getConversationQuote } from '@/packages/inbox/quote-state.server';
import { services } from '@db/schema';
import { stripInternalReplyLabel } from '@/packages/ai/src/reply-format';
import { cancelUndeliveredAiResponses } from '@/packages/automations/queue.server';
import { claimReplyDraft, finishReplyDraft } from '@/packages/inbox/drafts.server';
import { protectedRoute } from "@/packages/auth/server";
import { accessibleConversation } from "@/packages/inbox/server";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@db/index";
import { channelConnections, conversationEvents, conversations, messages, twilioAccounts } from "@db/schema";
import { decryptSecret, sendSms } from "@integrations/twilio";
import { decryptComplianceSecret } from "@/packages/compliance/secrets";
import { isMetaAuthError, sendMetaMessage, withinSocialReplyWindow } from "@channels/meta";
import { smsReplyBlockReason } from "@/packages/inbox/sms-reply";
import { hasScopedSmsConsent } from "@/packages/consent/server";

type Context = { params: Promise<{ id: string }> };
const bodySchema = z.object({ body: z.string().trim().max(1600).transform(stripInternalReplyLabel).pipe(z.string().min(1).max(1600)), draftId: z.string().uuid().optional(), estimateRevisionId: z.string().uuid().optional() });

async function handlePOST(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const access = await accessibleConversation(request, id);
  if (!access.ok) return access.error;
  const { conversation, client } = access.row;
  if (conversation.channel === 'WEBSITE') return NextResponse.json({error:'Website requests support unsent drafts only. No delivery channel is connected.'},{status:409});
  if (access.row.artist.requiresSupervisorApproval && access.user.role !== 'OWNER') return NextResponse.json({ error: 'A studio owner must review and send this reply.' }, { status: 403 });
  if (conversation.status === "CLOSED") return NextResponse.json({ error: "Reopen this conversation before replying." }, { status: 409 });
  let estimate: { revisionId: string; serviceId: string; priceCents: number; durationMinutes: number } | undefined;
  if (parsed.data.estimateRevisionId) {
    const quote = await getConversationQuote(access.user.organization_id, id);
    if (!quote || !['QUOTE_APPROVED', 'QUOTE_AI_SCHEDULING'].includes(quote.action) || quote.revisionId !== parsed.data.estimateRevisionId) return NextResponse.json({ error: 'The estimate changed. Prepare the current estimate reply again.' }, { status: 409 });
    const [service] = await db.select({ name: services.name }).from(services).where(and(eq(services.id, quote.serviceId), eq(services.organizationId, access.user.organization_id), eq(services.artistId, conversation.artistId), eq(services.active, true))).limit(1);
    if (!service || !parsed.data.body.includes(approvedEstimateReply(service.name, quote.priceCents, quote.durationMinutes))) return NextResponse.json({ error: 'Keep the prepared estimate sentence with its service, price and duration, or prepare the estimate reply again.' }, { status: 409 });
    estimate = { revisionId: quote.revisionId!, serviceId: quote.serviceId, priceCents: quote.priceCents, durationMinutes: quote.durationMinutes };
  }
  const draftId = parsed.data.draftId;
  if (draftId && !await claimReplyDraft(access.user.organization_id, id, draftId)) return NextResponse.json({ error: 'This draft is stale or has already been sent. Refresh before replying.' }, { status: 409 });
  let deliveryStarted = false;
  let completed = false;
  try {
  let providerMessageId: string | null = null;
  let providerStatus = "sent";
  let providerMetadata: Record<string, unknown>;
  if (conversation.channel === "SMS") {
    if (conversation.externalParticipantId === "studio-sms-review") return NextResponse.json({error:"Assign this shared SMS conversation before replying."},{status:409});
    const blocked = smsReplyBlockReason(client, conversation.lastInboundAt);
    if (blocked || !client.phone) return NextResponse.json({ error: blocked ?? "This client needs a phone number." }, { status: 409 });
    if (client.smsOptIn && !await hasScopedSmsConsent({ organizationId: access.user.organization_id, artistId: conversation.artistId, clientId: client.id, phone: client.phone })) return NextResponse.json({ error: "This client has no recorded SMS consent for this artist." }, { status: 409 });
    const number = await resolveArtistSmsNumber(access.user.organization_id, conversation.artistId);
    if (!number || !["APPROVED", "MOCK_APPROVED"].includes(number.complianceStatus)) return NextResponse.json({ error: "Outbound SMS is disabled until the artist's primary number and A2P campaign are active." }, { status: 409 });
    const [account] = number.twilioAccountId ? await db.select().from(twilioAccounts).where(and(eq(twilioAccounts.id, number.twilioAccountId), eq(twilioAccounts.organizationId, access.user.organization_id), eq(twilioAccounts.status, "ACTIVE"))) : [];
    if (!account) return NextResponse.json({ error: "Twilio is not configured for this artist." }, { status: 409 });
    deliveryStarted = true;
    const result = await sendSms({ to: client.phone, body: parsed.data.body, accountSid: account.accountSid, authToken: decryptSecret(account.authTokenEncrypted), ...(number.twilioMessagingServiceSid ? { messagingServiceSid: number.twilioMessagingServiceSid } : { from: number.phoneNumber }) });
    providerMessageId = result.sid;
    providerStatus = result.status;
    providerMetadata = { provider: "twilio", studioPhone: number.phoneNumber };
  } else if (["FACEBOOK", "INSTAGRAM"].includes(conversation.channel)) {
    if (!conversation.channelConnectionId || !conversation.externalParticipantId) return NextResponse.json({ error: "This social conversation is missing its account mapping." }, { status: 409 });
    if (!withinSocialReplyWindow(conversation.lastInboundAt)) return NextResponse.json({ error: "Meta's 24-hour reply window has expired. Wait for the client to message the account again." }, { status: 409 });
    const [connection] = await db.select().from(channelConnections).where(and(eq(channelConnections.id, conversation.channelConnectionId), eq(channelConnections.organizationId, access.user.organization_id), eq(channelConnections.artistId, conversation.artistId), eq(channelConnections.status, "ACTIVE"))).limit(1);
    if (!connection?.accessTokenEncrypted) return NextResponse.json({ error: "Reconnect this social account before replying." }, { status: 409 });
    let result;
    deliveryStarted = true;
    try { result = await sendMetaMessage({ externalAccountId: connection.externalAccountId, recipientId: conversation.externalParticipantId, accessToken: decryptComplianceSecret(connection.accessTokenEncrypted), text: parsed.data.body }); }
    catch (error) {
      const providerError = error instanceof Error ? error.message.slice(0, 500) : "Meta rejected the message.";
      await db.update(channelConnections).set({ ...(isMetaAuthError(error) ? { status: "ACTION_REQUIRED" } : {}), lastError: providerError, lastCheckedAt: new Date(), updatedAt: new Date() }).where(eq(channelConnections.id, connection.id));
      return NextResponse.json({ error: isMetaAuthError(error) ? "The social account authorization expired. Reconnect the account in Social messaging." : "Meta could not deliver this reply. Check the account status and try again." }, { status: 502 });
    }
    providerMessageId = result.message_id ?? result.id ?? null;
    providerMetadata = { provider: conversation.channel.toLowerCase(), account: connection.displayName };
  } else if (conversation.channel === 'WEB') {
    providerMetadata = { provider: 'web' };
  } else {
    return NextResponse.json({ error: `Manual replies are not configured for ${conversation.channel}.` }, { status: 409 });
  }

  const now = new Date();
  deliveryStarted = true;
  const [message] = await db.insert(messages).values({ conversationId: id, senderType: access.user.role, role: "assistant", content: parsed.data.body, externalMessageId: providerMessageId, metadata: { ...providerMetadata, status: providerStatus, sentByUserId: access.user.id, ...(estimate ? { estimate } : {}), ...(draftId ? { reviewedDraftId: draftId } : {}) } }).returning();
  await db.update(conversations).set({ lastMessageAt: now, updatedAt: now, inboundVersion: sql`${conversations.inboundVersion} + 1` }).where(eq(conversations.id, id));
  await cancelUndeliveredAiResponses(id, 'ARTIST_REPLIED');
  await db.insert(conversationEvents).values({ organizationId: access.user.organization_id, conversationId: id, userId: access.user.id, action: "MANUAL_REPLY_SENT", fromMode: conversation.aiEnabled ? "AI" : "HUMAN", toMode: conversation.aiEnabled ? "AI" : "HUMAN", details: { messageId: message.id, providerMessageId, channel: conversation.channel } });
  if (draftId) await finishReplyDraft(access.user.organization_id, id, draftId, 'SENT');
  completed = true;
  return NextResponse.json({ message, provider: { id: providerMessageId, status: providerStatus, channel: conversation.channel } });
  } finally {
    if (draftId && !completed) await finishReplyDraft(access.user.organization_id, id, draftId, deliveryStarted ? 'REVIEW_REQUIRED' : 'PENDING');
  }
}

export const POST = protectedRoute(handlePOST, false);
