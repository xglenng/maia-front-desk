import 'server-only';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '@db/index';
import { conversations, messages } from '@db/schema';
import { estimateProgress } from './estimate-policy';
import type { QuoteState } from './quote-policy';
export async function getEstimateProgress(organizationId: string, conversationId: string, quote: QuoteState | null) {
  const rows = await db.select({ id: messages.id, senderType: messages.senderType, role: messages.role, content: messages.content, createdAt: messages.createdAt, metadata: messages.metadata }).from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId)).where(and(eq(conversations.organizationId, organizationId), eq(conversations.id, conversationId))).orderBy(asc(messages.createdAt), asc(messages.id));
  return estimateProgress(quote?.revisionId ? { ...quote, revisionId: quote.revisionId } : null, rows);
}
