import { getEstimateProgress } from './estimate-progress.server';
import { getConversationQuote } from './quote-state.server';
import { parseQuoteState } from './quote-policy';
import 'server-only';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@db/index';
import { artists, automationJobs, conversationEvents, conversations, messages } from '@db/schema';
import { draftDetailsSchema, reviewableDraft, effectiveReplyMode } from './draft-policy';
import { shouldRunAi, canPrepareDraft } from './state';
import type { MaiaAgentContext } from '@/packages/ai/src/context-policy';

export async function latestDraft(organizationId: string, conversationId: string, inboundVersion: number, aiMode: string) {
  const [event] = await db.select({ id: conversationEvents.id, details: conversationEvents.details }).from(conversationEvents)
    .where(and(eq(conversationEvents.organizationId, organizationId), eq(conversationEvents.conversationId, conversationId), eq(conversationEvents.action, 'AI_DRAFT_CREATED')))
    .orderBy(desc(conversationEvents.createdAt), desc(conversationEvents.id)).limit(1);
  const draft = reviewableDraft(event, inboundVersion, aiMode);
  if (draft?.estimateRevisionId && (await getConversationQuote(organizationId, conversationId))?.revisionId !== draft.estimateRevisionId) return null;
  if (draft?.automationJobId && !await legacyQuoteDraftAllowed(organizationId, conversationId, draft.automationJobId)) return null;
  return draft;
}

export async function saveReplyDraft(context: MaiaAgentContext, body: string, inboundVersion: number, sourceMessageId: string, automationJobId?: string, manual = false, estimateRevisionId?: string) {
  const details = draftDetailsSchema.parse({ body: body.trim().slice(0, 1600), inboundVersion, sourceMessageId, status: 'PENDING', automationJobId, estimateRevisionId });
  return db.transaction(async tx => {
    const [artist] = await tx.select().from(artists).where(and(eq(artists.id, context.artistId), eq(artists.organizationId, context.organizationId))).for('update');
    const [conversation] = await tx.select().from(conversations).where(and(eq(conversations.id, context.conversationId), eq(conversations.organizationId, context.organizationId), eq(conversations.artistId, context.artistId))).for('update');
    if ((!artist || effectiveReplyMode(conversation?.aiReplyMode, artist.aiMode, artist.requiresSupervisorApproval) !== 'DRAFT') || !artist.receptionistEnabled || !conversation || !canPrepareDraft(conversation, manual) || conversation.inboundVersion !== inboundVersion) throw new Error('Draft is no longer current.');
    if (estimateRevisionId) await assertDraftQuoteRevision(tx, context.organizationId, context.conversationId, estimateRevisionId);
    const [source] = await tx.select().from(messages).where(eq(messages.conversationId, context.conversationId)).orderBy(desc(messages.createdAt)).limit(1);
    if (source?.id !== sourceMessageId || source.role !== 'user') throw new Error('This client message has already changed or been answered.');
    const [previous] = await tx.select().from(conversationEvents).where(and(eq(conversationEvents.organizationId, context.organizationId), eq(conversationEvents.conversationId, context.conversationId), eq(conversationEvents.action, 'AI_DRAFT_CREATED'))).orderBy(desc(conversationEvents.createdAt), desc(conversationEvents.id)).limit(1);
    const previousDetails = draftDetailsSchema.safeParse(previous?.details);
    if (previousDetails.success && previousDetails.data.inboundVersion === inboundVersion) {
      if (['SENDING', 'REVIEW_REQUIRED'].includes(previousDetails.data.status)) throw new Error('Review the previous delivery before preparing another draft.');
      if (automationJobId && previousDetails.data.automationJobId === automationJobId) return { id: previous.id };
    }
    const [event] = await tx.insert(conversationEvents).values({ organizationId: context.organizationId, conversationId: context.conversationId, action: 'AI_DRAFT_CREATED', details }).returning({ id: conversationEvents.id });
    return event;
  });
}

export async function claimReplyDraft(organizationId: string, conversationId: string, draftId: string) {
  return db.transaction(async tx => {
    const [owner] = await tx.select({ artistId: conversations.artistId }).from(conversations).where(and(eq(conversations.id, conversationId), eq(conversations.organizationId, organizationId)));
    if (!owner) return false;
    const [artist] = await tx.select().from(artists).where(and(eq(artists.id, owner.artistId), eq(artists.organizationId, organizationId))).for('update');
    const [conversation] = await tx.select().from(conversations).where(and(eq(conversations.id, conversationId), eq(conversations.organizationId, organizationId))).for('update');
    if (!conversation || conversation.status === 'CLOSED' || !artist) return false;
    const [event] = await tx.select().from(conversationEvents).where(and(eq(conversationEvents.organizationId, organizationId), eq(conversationEvents.conversationId, conversationId), eq(conversationEvents.action, 'AI_DRAFT_CREATED'))).orderBy(desc(conversationEvents.createdAt), desc(conversationEvents.id)).limit(1);
    const draft = reviewableDraft(event, conversation.inboundVersion, effectiveReplyMode(conversation.aiReplyMode, artist.aiMode, artist.requiresSupervisorApproval));
    if (!draft || draft.id !== draftId) return false;
    if (draft.automationJobId && !await legacyQuoteDraftAllowed(organizationId, conversationId, draft.automationJobId)) return false;
    if (draft.estimateRevisionId) { try { await assertDraftQuoteRevision(tx, organizationId, conversationId, draft.estimateRevisionId); } catch { return false; } }
    const [source] = await tx.select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(desc(messages.createdAt)).limit(1);
    if (source?.id !== draft.sourceMessageId || source.role !== 'user') return false;
    await tx.update(conversationEvents).set({ details: { ...draftDetailsSchema.parse(event.details), status: 'SENDING' } }).where(eq(conversationEvents.id, draftId));
    return true;
  });
}

export async function autoReplyStillAllowed(context: MaiaAgentContext) {
  const [state] = await db.select({ aiEnabled: conversations.aiEnabled, status: conversations.status, aiMode: artists.aiMode, aiReplyMode: conversations.aiReplyMode, requiresSupervisorApproval: artists.requiresSupervisorApproval }).from(conversations)
    .innerJoin(artists, and(eq(artists.id, conversations.artistId), eq(artists.organizationId, conversations.organizationId)))
    .where(and(eq(conversations.id, context.conversationId), eq(conversations.organizationId, context.organizationId), eq(conversations.artistId, context.artistId), eq(conversations.clientId, context.clientId))).limit(1);
  return Boolean(state && effectiveReplyMode(state.aiReplyMode, state.aiMode, state.requiresSupervisorApproval) !== 'DRAFT' && shouldRunAi(state));
}

export async function finishReplyDraft(organizationId: string, conversationId: string, draftId: string, status: 'SENT' | 'PENDING' | 'REVIEW_REQUIRED') {
  await db.update(conversationEvents).set({ details: sql`${conversationEvents.details} || ${JSON.stringify({ status })}::jsonb` })
    .where(and(eq(conversationEvents.id, draftId), eq(conversationEvents.organizationId, organizationId), eq(conversationEvents.conversationId, conversationId), sql`${conversationEvents.details}->>'status' = 'SENDING'`));
}

async function assertDraftQuoteRevision(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], organizationId: string, conversationId: string, revisionId: string) {
  const [event] = await tx.select().from(conversationEvents).where(and(eq(conversationEvents.organizationId, organizationId), eq(conversationEvents.conversationId, conversationId), inArray(conversationEvents.action, ['QUOTE_REQUESTED', 'QUOTE_APPROVED', 'QUOTE_AI_SCHEDULING', 'QUOTE_BOOKING_LINKED', 'QUOTE_ACCEPTED']))).orderBy(desc(conversationEvents.createdAt)).limit(1);
  const quote = event && parseQuoteState(event.action, event.details);
  if (!quote || (quote.revisionId || event.id) !== revisionId || !['QUOTE_APPROVED', 'QUOTE_AI_SCHEDULING'].includes(quote.action)) throw new Error('Estimate changed while drafting.');
}

async function legacyQuoteDraftAllowed(organizationId: string, conversationId: string, automationJobId: string) {
  const [job] = await db.select({ payload: automationJobs.payload }).from(automationJobs).where(and(eq(automationJobs.id, automationJobId), eq(automationJobs.organizationId, organizationId), eq(automationJobs.conversationId, conversationId))).limit(1);
  if (!(job?.payload as { quoteEventId?: string } | null)?.quoteEventId) return true;
  return (await getEstimateProgress(organizationId, conversationId, await getConversationQuote(organizationId, conversationId))).status === 'ACCEPTED';
}
