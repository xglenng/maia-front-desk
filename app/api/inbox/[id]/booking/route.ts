import { NextRequest, NextResponse } from 'next/server';
import { protectedRoute } from '@/packages/auth/server';
import { accessibleConversation } from '@/packages/inbox/server';
import { bookingApprovalReply, bookingApprovalSchema } from '@/packages/inbox/booking-approval-policy';
import { approveDraftBooking } from '@/packages/inbox/booking-approval.server';
import { resolveAuthenticatedMaiaAgentContext } from '@/packages/ai/src/context.server';
import { createDepositRequest,getContextTimezone } from '@/packages/ai/src/tools';
import { saveReplyDraft } from '@/packages/inbox/drafts.server';
import { scheduleConfirmedAppointmentAutomations } from '@/packages/automations/lifecycle.server';
async function post(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await accessibleConversation(request, id);
  if (!access.ok) return access.error;
  const parsed = bookingApprovalSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: 'Review the booking time and confirm client acceptance.' }, { status: 400 });
  const { context } = await resolveAuthenticatedMaiaAgentContext(request, { organizationId: access.user.organization_id, artistId: access.row.artist.id, clientId: access.row.client.id, conversationId: id });
  let appointmentId: string | undefined;
  try {
    const result = await approveDraftBooking(context, access.user, parsed.data);
    const appointment = result.appointment;
    appointmentId = appointment.id;
    let warning: string | null = null;
    let scheduled: string[] = [];
    if (appointment.status === 'CONFIRMED' && !result.suppressAutomatedMessages) {
      try { scheduled = (await scheduleConfirmedAppointmentAutomations(appointment.id)).scheduled; }
      catch { warning = 'Booking saved, but consent/reminder scheduling needs a retry. Approve again to retry safely.'; }
    }
    const deposit = appointment.status === 'PAYMENT_PENDING' ? appointment.depositCents || 0 : 0;
    const payment = deposit ? await createDepositRequest(context, appointment.id) : undefined;
    const draft = await saveReplyDraft(context, bookingApprovalReply(deposit, payment,{startsAt:appointment.startsAt,timeZone:await getContextTimezone(context.organizationId,context.artistId)}), access.row.conversation.inboundVersion, parsed.data.sourceMessageId, undefined, true, parsed.data.revisionId, appointment.id);
    return NextResponse.json({ ok: true, appointmentId, draftId: draft.id, depositRequired: Boolean(deposit), scheduled, warning, automationsSuppressed: result.suppressAutomatedMessages });
  } catch (error) {
    return NextResponse.json({ error: appointmentId ? 'Booking saved. The payment link or reply could not be prepared; use Prepare deposit reply to retry, or review the appointment in the calendar. Nothing was sent.' : error instanceof Error && !('code' in error) ? error.message : 'Could not approve booking.', ...(appointmentId ? { appointmentId } : {}) }, { status: 409 });
  }
}
export const POST = protectedRoute(post, false);
