import {appointmentDateLabel} from './booking-reply';
import { z } from 'zod';
export const bookingApprovalSchema = z.object({
  organizationId: z.string().uuid().optional(),
  revisionId: z.string().uuid(),
  sourceMessageId: z.string().uuid(),
  localStart: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  clientAccepted: z.literal(true),
  scheduleAutomations: z.boolean().default(true),
}).strict();
export function bookingApprovalReply(depositCents: number, payment?: { url?: string | null; provider?: string; handle?: string; instructions?: string }, appointment?: {startsAt:Date|string;timeZone:string}) {
  if (!depositCents) return appointment?`Appointment confirmed for ${appointmentDateLabel(appointment.startsAt,appointment.timeZone)}. See you then!`:'See you then.';
  const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(depositCents / 100);
  if (payment?.url) return `A ${amount} deposit is required to confirm your appointment. Please pay here: ${payment.url}`;
  if (payment?.provider === 'VENMO_MANUAL' && payment.handle && payment.instructions) return `A ${amount} deposit is required to confirm your appointment. ${payment.handle}: ${payment.instructions} Payment will be confirmed after review.`;
  throw new Error('The deposit payment link could not be prepared. No reply was sent.');
}
export function bookingApprovalMatches(input: { revisionId: string; sourceMessageId: string; start: string }, saved: { revisionId?: string; approvalSourceMessageId?: string; startsAt?: string }) {
  return input.revisionId === saved.revisionId && input.sourceMessageId === saved.approvalSourceMessageId && new Date(input.start).getTime() === new Date(saved.startsAt || '').getTime();
}

export function acceptsOfferedBooking(text: string) {
  return /^(?:yes[,! ]*)?(?:i['’]ll take it|i will take it|that time works(?: for me)?|book (?:it|that time)|let['’]s book it)[.! ]*$/i.test(text.trim());
}
