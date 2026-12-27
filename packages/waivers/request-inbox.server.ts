import 'server-only';
import {and, eq, sql} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {artists, automationJobs, clients, conversationEvents, conversations, messages, requestSubmissions} from '@/packages/db/src/schema';
import {requestDefinition} from './request-forms';
import {requestTypeLabel} from './request-starters';

type Executor = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Caller holds the submission row lock (or has just inserted the submission).
// Never match a public, unverified phone number to existing client history.
export async function connectRequestToInbox(tx: Executor, organizationId: string, submissionId: string) {
  const [submission] = await tx.select().from(requestSubmissions).where(and(eq(requestSubmissions.id, submissionId), eq(requestSubmissions.organizationId, organizationId))).for('update');
  if (!submission) throw Error('Request not found.');
  const existing = await requestConversation(organizationId, submissionId, tx);
  if (existing) return existing;
  const [artist] = await tx.select().from(artists).where(and(eq(artists.id, submission.artistId), eq(artists.organizationId, organizationId)));
  if (!artist) throw Error('Request artist not found.');
  const definition = requestDefinition.parse(submission.definition);
  const answers = submission.answers as Record<string, unknown>;
  const text = (id: string) => typeof answers[id] === 'string' ? answers[id] as string : '';
  const [client] = await tx.insert(clients).values({organizationId, firstName: text('first_name'), lastName: text('last_name'), phone: text('phone') || null, smsOptIn: false, smsConsentStatus: 'NOT_REQUESTED', marketingOptIn: false}).returning();
  const now = new Date();
  const [conversation] = await tx.insert(conversations).values({organizationId, artistId: artist.id, clientId: client.id, channel: 'WEBSITE', externalParticipantId: submission.id, status: 'OPEN', aiEnabled: artist.receptionistEnabled, aiReplyMode: 'DRAFT', unreadCount: 1, inboundVersion: 1, lastInboundAt: now, lastMessageAt: now}).returning();
  const details = definition.fields.filter(field => !['HEADING', 'PARAGRAPH', 'DIVIDER', 'IMAGE'].includes(field.type)).map(field => {
    const value = answers[field.id];
    return {question: field.label, answer: Array.isArray(value) ? value.join(', ') : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : typeof value === 'string' ? value : ''};
  }).filter(field => field.answer);
  const [message] = await tx.insert(messages).values({conversationId: conversation.id, senderType: 'CLIENT', role: 'user', externalMessageId: `website-request:${submission.id}`, content: `${requestTypeLabel(submission.requestType)} submitted through the website.\n${details.map(field=>`${field.question}: ${field.answer}`).join('\n\n').slice(0,14000)}`, metadata: {source: 'website-request', requestSubmissionId: submission.id, status: 'received'}}).returning();
  await tx.insert(conversationEvents).values({organizationId, conversationId: conversation.id, action: 'WEBSITE_REQUEST_RECEIVED', details: {submissionId: submission.id, formId: submission.formId, messageId: message.id}});
  await tx.insert(automationJobs).values({organizationId, artistId: artist.id, clientId: client.id, conversationId: conversation.id, type: 'WEBSITE_REQUEST_DRAFT', channel: 'WEBSITE', dedupeKey: `website-request-draft:${submission.id}`, status: 'PENDING', runAt: now, maxAttempts: 3, payload: {submissionId: submission.id, latestInboundMessageId: message.id, latestInboundVersion: 1}}).onConflictDoNothing();
  return {conversationId: conversation.id};
}

export async function requestConversation(organizationId: string, submissionId: string, executor: Executor | typeof db = db) {
  const [row] = await executor.select({conversationId: conversations.id}).from(conversationEvents)
    .innerJoin(conversations, and(eq(conversationEvents.conversationId, conversations.id), eq(conversationEvents.organizationId, conversations.organizationId)))
    .innerJoin(requestSubmissions, and(eq(requestSubmissions.id, submissionId), eq(requestSubmissions.organizationId, conversations.organizationId), eq(requestSubmissions.artistId, conversations.artistId)))
    .where(and(eq(conversationEvents.organizationId, organizationId), eq(conversationEvents.action, 'WEBSITE_REQUEST_RECEIVED'), eq(conversations.channel, 'WEBSITE'), sql`${conversationEvents.details}->>'submissionId' = ${submissionId}`)).limit(1);
  return row ?? null;
}
