import { studioFeatures } from '@/packages/billing/features.server';
import {websiteRequestConversationSource} from '@/packages/waivers/request-inbox-source.server';
import { conversationBookingSuggestion } from '@/packages/inbox/booking-selection-policy';
import { getEstimateProgress } from '@/packages/inbox/estimate-progress.server';
import { usesInternalScheduling } from '@/packages/scheduling/service';
import { smsReplyBlockReason } from "@/packages/inbox/sms-reply";
import { effectiveReplyMode } from '@/packages/inbox/draft-policy';
import { getConversationQuote } from '@/packages/inbox/quote-state.server';
import { latestDraft } from '@/packages/inbox/drafts.server';
import { appointments, services } from '@db/schema';
import { and, or, inArray, isNull, sql } from 'drizzle-orm';
import { protectedRoute } from "@/packages/auth/server";
import { accessibleConversation } from "@/packages/inbox/server";
import { applyInboxAction, conversationMode, type InboxAction } from "@/packages/inbox/state";
import { NextRequest, NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@db/index";
import { organizations, artists, automationJobs, conversationEvents, conversations, messages, users } from "@db/schema";
import { cancelUndeliveredAiResponses } from "@/packages/automations/queue.server";

type Context = { params: Promise<{ id: string }> };
const actionSchema = z.object({ action: z.enum(["TAKE_OVER", "RETURN_TO_AI", "MARK_READ", "CLOSE", "REOPEN", "SET_REPLY_MODE", "ASSIGN_SHARED_SMS"]), artistId: z.string().uuid().optional(), aiMode: z.enum(['DRAFT', 'ASSISTED', 'DEFAULT']).optional(), enableAi: z.literal(true).optional() });

async function handleGET(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const access = await accessibleConversation(request, id);
  if (!access.ok) return access.error;
  const messageRows = await db.select().from(messages).where(eq(messages.conversationId, id)).orderBy(asc(messages.createdAt));
  const eventRows = await db.select({
    id: conversationEvents.id,
    action: conversationEvents.action,
    fromMode: conversationEvents.fromMode,
    toMode: conversationEvents.toMode,
    details: conversationEvents.details,
    createdAt: conversationEvents.createdAt,
    userName: users.name,
  }).from(conversationEvents)
    .leftJoin(users, eq(conversationEvents.userId, users.id))
    .where(eq(conversationEvents.conversationId, id))
    .orderBy(desc(conversationEvents.createdAt));
  const { conversation, artist, client } = access.row;
  const replyMode = effectiveReplyMode(conversation.aiReplyMode, artist.aiMode, artist.requiresSupervisorApproval);
  const quote = await getConversationQuote(access.user.organization_id, id);
  const estimateProgress = await getEstimateProgress(access.user.organization_id, id, quote);
  const [organization] = await db.select({ timezone: organizations.timezone }).from(organizations).where(eq(organizations.id, access.user.organization_id));
  const [booking]=quote?.appointmentId?await db.select({id:appointments.id,startsAt:appointments.startsAt,status:appointments.status,depositStatus:appointments.depositStatus,depositCents:appointments.depositCents}).from(appointments).where(and(eq(appointments.id,quote.appointmentId),eq(appointments.organizationId,access.user.organization_id),eq(appointments.artistId,artist.id),eq(appointments.clientId,client.id),eq(appointments.conversationId,id))).limit(1):[];
  return NextResponse.json({
    sharedSmsArtists: conversation.channel === 'SMS' && conversation.externalParticipantId === 'studio-sms-review' && access.user.role === 'OWNER'
      ? await db.select({id:artists.id,name:artists.displayName}).from(artists).where(and(eq(artists.organizationId, access.user.organization_id),isNull(artists.deactivatedAt)))
      : [],
    websiteRequest:conversation.channel === 'WEBSITE' ? await websiteRequestConversationSource(access.user.organization_id,id) : null,
    booking:booking??null,
    bookingSuggestion: quote && !quote.appointmentId && estimateProgress.status === 'ACCEPTED' ? conversationBookingSuggestion(messageRows, organization?.timezone || 'UTC', new Date(), eventRows.find(event => event.action === 'QUOTE_APPROVED' && ((event.details as { revisionId?: string } | null)?.revisionId === quote.revisionId || event.id === quote.revisionId))?.createdAt) : null,
    timezone: organization?.timezone || 'UTC',
    estimateProgress,
    conversation: { ...conversation, replyMode, mode: conversationMode(conversation) },
    quote,
    schedulingProvider: await usesInternalScheduling(access.user.organization_id, artist.id) ? 'INTERNAL' : 'SQUARE',
    invoiceServices: await db.select({id:services.id,name:services.name}).from(services).where(and(eq(services.organizationId,access.user.organization_id),eq(services.artistId,artist.id),eq(services.active,true))),
    quoteServices: await db.select({ id: services.id, name: services.name, durationMinutes: services.durationMinutes, basePriceCents: services.basePriceCents }).from(services).where(and(eq(services.organizationId, access.user.organization_id), eq(services.artistId, artist.id), or(eq(services.pricingType, 'QUOTE'), eq(services.serviceType, 'TATTOO')), eq(services.active, true))),
    artist: { id: artist.id, displayName: artist.displayName, calendarColor:artist.calendarColor, aiMode: artist.aiMode, requiresSupervisorApproval: artist.requiresSupervisorApproval },
    draft: await latestDraft(access.user.organization_id, id, conversation.inboundVersion, replyMode),
    smsReplyBlockReason: conversation.channel === "SMS" ? smsReplyBlockReason(client, conversation.lastInboundAt) : null,
    client: { id: client.id, name: `${client.firstName}${client.lastName ? ` ${client.lastName}` : ""}`, phone: client.phone, email: client.email, smsOptIn: client.smsOptIn },
    messages: messageRows,
    events: eventRows,
  });
}

async function handlePATCH(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const parsed = actionSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const access = await accessibleConversation(request, id);
  if (!access.ok) return access.error;
  const action = parsed.data.action as InboxAction;
  if (parsed.data.action === 'ASSIGN_SHARED_SMS') {
    if (access.user.role !== 'OWNER') return NextResponse.json({error:'Owner access required.'},{status:403});
    const target = parsed.data.artistId;
    if (!target) return NextResponse.json({error:'Choose an artist.'},{status:400});
    const organizationId = access.user.organization_id;
    const assigned = await db.transaction(async tx => {
      const [artist] = await tx.select({id:artists.id}).from(artists).where(and(
        eq(artists.id,target),eq(artists.organizationId,organizationId),isNull(artists.deactivatedAt),
      )).for('update');
      if (!artist) return false;
      const [updated] = await tx.update(conversations).set({
        artistId:target,externalParticipantId:null,aiEnabled:false,inboundVersion:sql`${conversations.inboundVersion} + 1`,updatedAt:new Date(),
      }).where(and(eq(conversations.id,id),eq(conversations.organizationId,organizationId),
        eq(conversations.channel,'SMS'),eq(conversations.externalParticipantId,'studio-sms-review'),
      )).returning({id:conversations.id});
      if (!updated) return false;
      await tx.insert(conversationEvents).values({
        organizationId,conversationId:id,userId:access.user.id,action:'SHARED_SMS_ASSIGNED',details:{artistId:target},
      });
      return true;
    });
    return assigned ? NextResponse.json({ok:true}) : NextResponse.json({error:'This conversation or artist is no longer available for assignment.'},{status:409});
  }
  if (access.row.conversation.externalParticipantId === 'studio-sms-review' && parsed.data.action === 'RETURN_TO_AI') {
    return NextResponse.json({error:'Assign the shared SMS conversation before enabling Maia replies.'},{status:409});
  }
  if (parsed.data.action === 'SET_REPLY_MODE') {
    const { aiMode, enableAi } = parsed.data;
    if (enableAi) {
      if (!(await studioFeatures(access.user.organization_id)).aiReplies) return NextResponse.json({ error: 'Reply settings require Maia AI.' }, { status: 403 });
      if (access.row.conversation.externalParticipantId === 'studio-sms-review') return NextResponse.json({ error: 'Assign the shared SMS conversation before enabling Maia replies.' }, { status: 409 });
    }
    if (access.row.artist.requiresSupervisorApproval && aiMode !== 'DRAFT' && aiMode !== 'DEFAULT') return NextResponse.json({ error: 'Owner approval is required; automatic replies are disabled for this artist.' }, { status: 403 });
    if (access.row.conversation.channel === 'WEBSITE' && aiMode !== 'DRAFT') return NextResponse.json({error:'Website requests remain in Draft mode.'},{status:409});
    if (!aiMode) return NextResponse.json({ error: 'Choose a reply mode.' }, { status: 400 });
    const changed = await db.transaction(async tx => {
      const [updated] = await tx.update(conversations).set({
        aiReplyMode: aiMode === 'DEFAULT' ? null : aiMode,
        inboundVersion: sql`${conversations.inboundVersion} + 1`,
        updatedAt: new Date(),
        ...(enableAi ? { aiEnabled: true, humanTakeoverAt: null, humanTakeoverByUserId: null } : {}),
      }).where(and(
        eq(conversations.id, id),
        eq(conversations.organizationId, access.user.organization_id),
        ...(enableAi ? [sql`${conversations.status} <> 'CLOSED'`] : []),
      )).returning({ id: conversations.id });
      if (!updated) return false;
      await tx.update(automationJobs).set({ status: 'CANCELLED', completedAt: new Date(), lastErrorCode: 'REPLY_MODE_CHANGED' }).where(and(eq(automationJobs.organizationId, access.user.organization_id), eq(automationJobs.conversationId, id), eq(automationJobs.type, 'AI_RESPONSE'), inArray(automationJobs.status, ['PENDING', 'RETRY', 'PROCESSING'])));
      await tx.insert(conversationEvents).values({ organizationId: access.user.organization_id, conversationId: id, userId: access.user.id, action: 'AI_REPLY_MODE_CHANGED', details: { aiMode, scope: 'conversation', ...(enableAi ? { aiEnabled: true } : {}) } });
      return true;
    });
    if (!changed) return NextResponse.json({ error: 'Reopen the conversation before choosing a reply mode.' }, { status: 409 });
    return NextResponse.json({ aiMode });
  }
  const before = access.row.conversation;
  const previousMode = conversationMode(before);
  const next = applyInboxAction({ aiEnabled: before.aiEnabled, status: before.status, unreadCount: before.unreadCount }, action);
  const now = new Date();
  const values: Partial<typeof conversations.$inferInsert> = {
    aiEnabled: next.aiEnabled,
    status: next.status,
    unreadCount: next.unreadCount,
    updatedAt: now,
  };
  if (action === "TAKE_OVER") {
    values.humanTakeoverAt = now;
    values.humanTakeoverByUserId = access.user.id;
  } else if (action === "RETURN_TO_AI") {
    values.humanTakeoverAt = null;
    values.humanTakeoverByUserId = null;
  } else if (action === "MARK_READ") {
    values.lastReadAt = now;
  }
  const [updated] = await db.update(conversations).set(values).where(eq(conversations.id, id)).returning();
  if (!updated.aiEnabled || updated.status === "CLOSED") await cancelUndeliveredAiResponses(id, action === "TAKE_OVER" ? "HUMAN_TAKEOVER" : "CONVERSATION_CLOSED");
  await db.insert(conversationEvents).values({
    organizationId: access.user.organization_id,
    conversationId: id,
    userId: access.user.id,
    action,
    fromMode: previousMode,
    toMode: conversationMode(updated),
  });
  return NextResponse.json({ conversation: { ...updated, mode: conversationMode(updated) } });
}

export const GET = protectedRoute(handleGET, false);
export const PATCH = protectedRoute(handlePATCH, false);
