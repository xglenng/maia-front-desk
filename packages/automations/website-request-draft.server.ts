import 'server-only';
import {and, eq, sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '@/packages/db/src';
import {artists, conversationEvents, conversations, messages, requestSubmissions} from '@/packages/db/src/schema';
import {studioFeatures} from '@/packages/billing/features.server';
import {runMaiaAgent} from '@/packages/ai/src/agent.server';
import {shouldRunAi} from '@/packages/inbox/state';
import {requestConversation} from '@/packages/waivers/request-inbox.server';
import {renewAutomationJobLease, updateClaimedJob, type ClaimedAutomationJob} from './queue.server';

const payloadSchema = z.object({submissionId:z.string().uuid(), latestInboundMessageId:z.string().uuid(), latestInboundVersion:z.number().int().positive()});

// This job has no delivery phase. It can only create an unsent reply draft.
export async function processWebsiteRequestDraft(job: ClaimedAutomationJob) {
  const finish = async (status:'COMPLETED'|'CANCELLED', code?:string) => {
    await updateClaimedJob(job, {status, completedAt:new Date(), lastErrorCode:code ?? null, lockedAt:null, lockExpiresAt:null, lockToken:null});
    return {id:job.id,status};
  };
  const parsed = payloadSchema.safeParse(job.payload);
  if (!parsed.success || job.channel !== 'WEBSITE' || !job.conversationId) return finish('CANCELLED','INVALID_WEBSITE_REQUEST');
  const payload = parsed.data;
  const [submission] = await db.select().from(requestSubmissions).where(and(eq(requestSubmissions.id,payload.submissionId),eq(requestSubmissions.organizationId,job.organizationId),eq(requestSubmissions.artistId,job.artistId)));
  const linked = await requestConversation(job.organizationId,payload.submissionId);
  const [source] = await db.select().from(messages).where(and(eq(messages.id,payload.latestInboundMessageId),eq(messages.conversationId,job.conversationId),eq(messages.externalMessageId,`website-request:${payload.submissionId}`),eq(messages.senderType,'CLIENT'),eq(messages.role,'user')));
  if (!submission || linked?.conversationId !== job.conversationId || !source) return finish('CANCELLED','INVALID_WEBSITE_REQUEST');
  const eligible = async () => {
    if (!job.lockToken || !await renewAutomationJobLease(job.id,job.lockToken)) return false;
    const [row] = await db.select({conversation:conversations,enabled:artists.receptionistEnabled}).from(conversations)
      .innerJoin(artists,and(eq(artists.id,conversations.artistId),eq(artists.organizationId,conversations.organizationId)))
      .where(and(eq(conversations.id,job.conversationId!),eq(conversations.organizationId,job.organizationId),eq(conversations.artistId,job.artistId),eq(conversations.clientId,job.clientId),eq(conversations.channel,'WEBSITE')));
    return Boolean(row?.enabled && row.conversation.aiReplyMode === 'DRAFT' && row.conversation.inboundVersion === payload.latestInboundVersion && shouldRunAi(row.conversation));
  };
  if (!await eligible() || !(await studioFeatures(job.organizationId)).aiReplies) return finish('CANCELLED','WEBSITE_DRAFT_PAUSED_OR_UNAVAILABLE');
  const existingDraft = async () => (await db.select({id:conversationEvents.id}).from(conversationEvents).where(and(eq(conversationEvents.organizationId,job.organizationId),eq(conversationEvents.conversationId,job.conversationId!),eq(conversationEvents.action,'AI_DRAFT_CREATED'),sql`${conversationEvents.details}->>'inboundVersion' = ${String(payload.latestInboundVersion)}`)).limit(1))[0];
  if (await existingDraft()) return finish('COMPLETED');
  const result = await runMaiaAgent({organizationId:job.organizationId,artistId:job.artistId,clientId:job.clientId,conversationId:job.conversationId,channel:'WEBSITE'}, {
    message:source.content,messageAlreadyStored:true,draftOnly:true,automationJobId:job.id,automationInboundVersion:payload.latestInboundVersion,
    automationGuard:async()=>await eligible() && !await existingDraft(),
  });
  if ('error' in result) return finish('CANCELLED','WEBSITE_DRAFT_SUPPRESSED');
  if (!result.draft) throw Error('Website request must produce an unsent draft.');
  // Draft IDs belong to conversation_events, never automation_jobs.result_message_id.
  return finish('COMPLETED');
}
