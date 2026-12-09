import { getEstimateProgress } from '@/packages/inbox/estimate-progress.server';
import { quoteAllowsScheduling } from '@/packages/inbox/quote-policy';
import 'server-only';
import { and, eq } from 'drizzle-orm';
import { db } from '@db/index';
import { conversations } from '@db/schema';
import { getConversationQuote } from '@/packages/inbox/quote-state.server';

export async function schedulingQuote(organizationId: string, artistId: string, serviceId?: string, conversationId?: string, clientId?: string, purpose: 'BOOKING' | 'AVAILABILITY' = 'BOOKING') {
  if (!serviceId || !conversationId) return null;
  const [conversation] = await db.select().from(conversations).where(and(eq(conversations.id, conversationId), eq(conversations.organizationId, organizationId), eq(conversations.artistId, artistId))).limit(1);
  if (!conversation || (clientId && conversation.clientId !== clientId) || !conversation.aiEnabled || conversation.status !== 'OPEN') return null;
  const quote = await getConversationQuote(organizationId, conversationId);
  return quote && quoteAllowsScheduling(quote.action, purpose) && quote.serviceId === serviceId && (await getEstimateProgress(organizationId, conversationId, quote)).status === 'ACCEPTED' ? quote : null;
}
