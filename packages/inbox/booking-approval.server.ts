import {bookingNeedsBirthDate,BIRTH_DATE_REQUEST} from '@/packages/waivers/booking-birth-date.server';
import 'server-only';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@db/index';
import { appointments, artists, clients, conversationEvents, conversations, messages, organizations, services } from '@db/schema';
import { lockArtistCalendar, nativeCalendarEnabled, nativeSlotAvailable } from '@/packages/booking/src/native-calendar.server';
import { localDateTimeToUtc, localDateString } from '@/packages/booking/src/time';
import { approvedQuoteDeposit, parseQuoteState } from './quote-policy';
import { estimateProgress } from './estimate-policy';
import { bookingApprovalMatches } from './booking-approval-policy';
import { effectiveReplyMode } from './draft-policy';
import { newAppointmentProcessor } from '@/packages/payments/square-deposits.server';
import type { MaiaAgentContext } from '@/packages/ai/src/context-policy';
import type { z } from 'zod';
import type { bookingApprovalSchema } from './booking-approval-policy';

export async function approveDraftBooking(context: MaiaAgentContext, user: { id: string; role: string }, input: z.input<typeof bookingApprovalSchema>) {
  return db.transaction(async tx => {
    // Same artist-first lock order as draft creation and native calendar writes.
    await lockArtistCalendar(tx, context.organizationId, context.artistId);
    const [artist] = await tx.select().from(artists).where(and(eq(artists.id, context.artistId), eq(artists.organizationId, context.organizationId)));
    if (!artist || artist.deactivatedAt || (user.role !== 'OWNER' && (user.role !== 'ARTIST' || artist.userId !== user.id || artist.requiresSupervisorApproval))) throw new Error('An authorized owner or artist must approve this booking.');
    const [conversation] = await tx.select().from(conversations).where(and(eq(conversations.id, context.conversationId), eq(conversations.organizationId, context.organizationId), eq(conversations.artistId, context.artistId), eq(conversations.clientId, context.clientId))).for('update');
    if (!conversation || conversation.status === 'CLOSED' || effectiveReplyMode(conversation.aiReplyMode, artist.aiMode, artist.requiresSupervisorApproval) !== 'DRAFT') throw new Error('Reopen this conversation in draft mode before approving a booking.');
    if (!await nativeCalendarEnabled(tx, context.organizationId, context.artistId)) throw new Error('This approval flow requires Maia scheduling.');
    const [organization] = await tx.select().from(organizations).where(eq(organizations.id, context.organizationId));
    const timezone = organization?.timezone || 'UTC';
    const start = localDateTimeToUtc(input.localStart, timezone);
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(start);
    if (`${localDateString(start, timezone)}T${parts}` !== input.localStart) throw new Error('Choose a valid studio-local date and time.');
    const [event] = await tx.select().from(conversationEvents).where(and(eq(conversationEvents.organizationId, context.organizationId), eq(conversationEvents.conversationId, context.conversationId), inArray(conversationEvents.action, ['QUOTE_REQUESTED','QUOTE_APPROVED','QUOTE_AI_SCHEDULING','QUOTE_BOOKING_LINKED','QUOTE_ACCEPTED']))).orderBy(desc(conversationEvents.createdAt)).limit(1);
    const quote = event && parseQuoteState(event.action, event.details);
    if (quote && !quote.revisionId) quote.revisionId = event.id;
    if (!quote || quote.revisionId !== input.revisionId) throw new Error('The estimate changed. Refresh before approving.');
    if (quote.appointmentId) {
      if (!bookingApprovalMatches({ ...input, start: start.toISOString() }, event.details as Parameters<typeof bookingApprovalMatches>[1])) throw new Error('This estimate already has a different booking.');
      const [existing] = await tx.select().from(appointments).where(and(eq(appointments.id, quote.appointmentId), eq(appointments.organizationId, context.organizationId), eq(appointments.artistId, context.artistId), eq(appointments.clientId, context.clientId), eq(appointments.conversationId, context.conversationId)));
      if (!existing || !['CONFIRMED','PAYMENT_PENDING'].includes(existing.status)) throw new Error('Review the linked appointment before continuing.');
      const suppressed = (event.details as { suppressAutomatedMessages?: boolean }).suppressAutomatedMessages === true;
      if (suppressed !== (input.scheduleAutomations === false)) throw new Error('This booking already has a different automation preference. Review its existing settings.');
      return { appointment: existing, duplicate: true, suppressAutomatedMessages: suppressed };
    }
    if (!['QUOTE_APPROVED','QUOTE_AI_SCHEDULING'].includes(quote.action)) throw new Error('Save an estimate before approving a booking.');
    const evidence = await tx.select().from(messages).where(eq(messages.conversationId, context.conversationId)).orderBy(messages.createdAt, messages.id);
    const source = evidence.at(-1);
    if (source?.id !== input.sourceMessageId || source.senderType !== 'CLIENT' || source.role !== 'user') throw new Error('The conversation changed. Review the latest client response.');
    if (estimateProgress({ ...quote, revisionId: input.revisionId }, evidence).status !== 'ACCEPTED') throw new Error('Send the current estimate and obtain acceptance before booking.');
    const [service] = await tx.select().from(services).where(and(eq(services.id, quote.serviceId), eq(services.organizationId, context.organizationId), eq(services.artistId, context.artistId), eq(services.active, true)));
    const [client] = await tx.select().from(clients).where(and(eq(clients.id, context.clientId), eq(clients.organizationId, context.organizationId)));
    if (!service || !client?.firstName?.trim()) throw new Error('An active service and client name are required.');
    if(await bookingNeedsBirthDate(tx,context,service.id))throw new Error(BIRTH_DATE_REQUEST);
    const end = new Date(start.getTime() + quote.durationMinutes * 60000);
    if (!await nativeSlotAvailable(tx, context.organizationId, context.artistId, start, end, undefined, true)) throw new Error('That time is no longer available. Choose a future time without a booking or time-off conflict.');
    const depositCents = approvedQuoteDeposit(quote.priceCents, service);
    if (depositCents > quote.priceCents) throw new Error('The service deposit exceeds the approved price. Correct the service deposit first.');
    const [appointment] = await tx.insert(appointments).values({ organizationId: context.organizationId, artistId: context.artistId, clientId: context.clientId, conversationId: context.conversationId, serviceId: service.id, startsAt: start, endsAt: end, status: depositCents ? 'PAYMENT_PENDING' : 'CONFIRMED', priceCents: quote.priceCents, depositCents: depositCents || null, depositStatus: depositCents ? 'PENDING' : 'WAIVED', paymentProvider: await newAppointmentProcessor(context.organizationId, context.artistId, service.paymentProvider), schedulingProvider: 'INTERNAL', notes: 'Client-selected time approved by artist in draft mode. Deposit-required slots are not reserved until payment is confirmed.' }).returning();
    await tx.insert(conversationEvents).values({ organizationId: context.organizationId, conversationId: context.conversationId, userId: user.id, action: 'QUOTE_ACCEPTED', details: { ...quote, appointmentId: appointment.id, bookingId: appointment.id, startsAt: start.toISOString(), endsAt: end.toISOString(), approvalSourceMessageId: input.sourceMessageId, bookingApprovedByUserId: user.id, staffTimeApproval: true, suppressAutomatedMessages: input.scheduleAutomations === false }, fromMode: conversation.aiEnabled ? 'AI' : 'HUMAN', toMode: conversation.aiEnabled ? 'AI' : 'HUMAN' });
    return { appointment, duplicate: false, suppressAutomatedMessages: input.scheduleAutomations === false };
  });
}
