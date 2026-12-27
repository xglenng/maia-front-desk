import 'server-only';
import {and, eq, sql} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {automationJobs, conversationEvents, conversations, requestSubmissions} from '@/packages/db/src/schema';

export async function websiteRequestConversationSource(organizationId:string, conversationId:string) {
  const [row] = await db.select({id:requestSubmissions.id,draftStatus:automationJobs.status}).from(conversationEvents)
    .innerJoin(conversations,and(eq(conversations.id,conversationEvents.conversationId),eq(conversations.organizationId,conversationEvents.organizationId)))
    .innerJoin(requestSubmissions,and(eq(requestSubmissions.organizationId,conversations.organizationId),eq(requestSubmissions.artistId,conversations.artistId),sql`${requestSubmissions.id}::text = ${conversationEvents.details}->>'submissionId'`))
    .leftJoin(automationJobs,and(eq(automationJobs.organizationId,organizationId),eq(automationJobs.conversationId,conversationId),eq(automationJobs.type,'WEBSITE_REQUEST_DRAFT')))
    .where(and(eq(conversationEvents.organizationId,organizationId),eq(conversationEvents.conversationId,conversationId),eq(conversations.channel,'WEBSITE'),eq(conversationEvents.action,'WEBSITE_REQUEST_RECEIVED'))).limit(1);
  return row ?? null;
}
