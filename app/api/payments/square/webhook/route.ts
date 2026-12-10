import {preparePaidConfirmationDraft} from '@/packages/inbox/paid-confirmation.server';
import {paidAppointmentReply} from '@/packages/inbox/booking-reply';
import {preparePaidAppointmentConsent} from '@/packages/waivers/prepare-paid.server';
import {handleSquareFinancialEvent} from '@/packages/payments/square-events.server';
import {depositSquareContext,SquareDepositBindingError} from '@/packages/payments/square-deposits.server';
import {assertSquarePaymentsEnabled,requireSquarePaymentScopes,squarePaymentMatches,type SquareVerifiedPayment} from '@/packages/payments/square-policy';
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, gte, lt, ne, sql } from 'drizzle-orm';
import { db,pool } from '@db/index';
import {
  appointments,
  clients,
  conversations,
  messages,
  organizations,
  payments,
  services,
  schedulingConnections,
} from '@db/schema';
import { sendStudioSms } from '@integrations/studio-sms';
import { createSchedulingBooking, usesInternalScheduling } from '@/packages/scheduling/service';
import { SquareApiClient } from '@/packages/scheduling/square/client';
import { squareAccessToken } from '@/packages/scheduling/square/credentials';
import { scheduleConfirmedAppointmentAutomations, schedulePaymentConfirmation } from '@/packages/automations/lifecycle.server';
import { cancelAppointmentLifecycleJobs } from '@/packages/automations/lifecycle.server';
import { MANUAL_CALENDAR_NOTE_PREFIX } from '@/packages/studio/native-calendar-policy';

type SquarePayment = {
  id?: string;
  order_id?: string;
  status?: string;
  amount_money?: {
    amount?: number;
    currency?: string;
  };
};

type SquareWebhookEvent = {
  merchant_id?: string;
  type?: string;
  event_id?: string;
  data?: {
    type?: string;
    id?: string;
    object?: {
      payment?: SquarePayment;
    };
  };
};

function webhookUrl() {
  if(process.env.SQUARE_WEBHOOK_NOTIFICATION_URL)return process.env.SQUARE_WEBHOOK_NOTIFICATION_URL;
  const base =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.TWILIO_WEBHOOK_BASE_URL;

  if (!base) {
    throw new Error('NEXT_PUBLIC_APP_URL is not configured.');
  }

  return `${base.replace(/\/$/, '')}/api/payments/square/webhook`;
}

function verifySquareSignature(
  body: string,
  signature: string,
  signatureKey: string,
) {
  const payload = webhookUrl() + body;

  const expected = crypto
    .createHmac('sha256', signatureKey)
    .update(payload)
    .digest('base64');

  const suppliedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);

  return (
    suppliedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)
  );
}

async function handleWebhook(request: NextRequest) {
  const signatureKey = process.env.SQUARE_WEBHOOK_SIGNATURE_KEY;

  if (!signatureKey) {
    return NextResponse.json(
      { error: 'Square webhook signature key is not configured' },
      { status: 503 },
    );
  }

  const signature = request.headers.get('x-square-hmacsha256-signature');

  if (!signature) {
    return NextResponse.json(
      { error: 'Missing Square webhook signature' },
      { status: 400 },
    );
  }

  const body = await request.text();

  let valid=false;try{valid=verifySquareSignature(body,signature,signatureKey);}catch{return NextResponse.json({error:'Square webhook configuration is unavailable.'},{status:503});}
  if (!valid) {
    return NextResponse.json(
      { error: 'Invalid Square webhook signature' },
      { status: 400 },
    );
  }

  let event: SquareWebhookEvent;

  try {
    event = JSON.parse(body) as SquareWebhookEvent;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body' },
      { status: 400 },
    );
  }

  if(!event||typeof event!=='object')return NextResponse.json({error:'Invalid event.'},{status:400});
  const financial=await handleSquareFinancialEvent(event as any);
  if(financial)return financial;
  if (event.type !== 'payment.updated') {
    return NextResponse.json({ received: true });
  }

  if(!event||typeof event!=='object')return NextResponse.json({error:'Invalid event.'},{status:400});
  const payment = event.data?.object?.payment;

  if (typeof payment?.order_id!=='string'||!payment.order_id||typeof payment.id!=='string'||!payment.id||typeof event.merchant_id!=='string'||!event.merchant_id) {
    return NextResponse.json({ received: true });
  }

  let [localPayment] = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.provider, 'square'),
        eq(payments.providerCheckoutSessionId, payment.order_id),
      ),
    )
    .limit(1);

  if (!localPayment) {
    console.warn(
      JSON.stringify({
        event: 'square_webhook_payment_not_found',
        squareEventId: event.event_id,
        squarePaymentId: payment.id,
        squareOrderId: payment.order_id,
      }),
    );

    return NextResponse.json({ received: true });
  }

  try{assertSquarePaymentsEnabled();}catch{return NextResponse.json({error:'Square payment reconciliation is unavailable.'},{status:503});}
  const lockKey='square-payment:'+localPayment.id;
  const lock=await pool.connect();let locked=false;
  try{
    const claim=await lock.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',[lockKey]);
    locked=claim.rows[0]?.locked===true;
    if(!locked)return NextResponse.json({error:'Square payment reconciliation is busy.'},{status:503});
    [localPayment]=await db.select().from(payments).where(and(eq(payments.id,localPayment.id),eq(payments.organizationId,localPayment.organizationId))).limit(1);
    if(!localPayment)return NextResponse.json({error:'Payment not found.'},{status:409});
    if(!localPayment.squareMerchantId||!localPayment.squareLocationId||localPayment.squareEnvironment!==assertSquarePaymentsEnabled()||event.merchant_id!==localPayment.squareMerchantId)return NextResponse.json({error:'Square merchant or environment mismatch.'},{status:409});
    const [appointment]=await db.select().from(appointments).where(and(eq(appointments.id,localPayment.appointmentId),eq(appointments.organizationId,localPayment.organizationId))).limit(1);
    if(!appointment||appointment.paymentProvider!=='SQUARE'||localPayment.purpose!=='DEPOSIT'||appointment.depositCents!==localPayment.amountCents)return NextResponse.json({error:'Square deposit reference mismatch.'},{status:409});
    let remote:SquareVerifiedPayment;
    try{
      const {client}=await depositSquareContext(localPayment.organizationId,appointment.artistId,localPayment);
      remote=await client.retrievePayment(payment.id);
    }catch(e){return NextResponse.json({error:'Square payment verification is temporarily unavailable.'},{status:e instanceof SquareDepositBindingError?409:503});}
    if(!squarePaymentMatches({orderId:localPayment.providerCheckoutSessionId!,locationId:localPayment.squareLocationId,amountCents:localPayment.amountCents,currency:localPayment.currency},remote,payment.id)||
      (localPayment.providerPaymentIntentId&&localPayment.providerPaymentIntentId!==remote.id))return NextResponse.json({error:'Square payment reference or amount mismatch.'},{status:409});
    // Never downgrade a settled/refunded ledger for duplicate or delayed events.
    if(localPayment.status==='PAID'||localPayment.status.startsWith('REFUND')){
      if(localPayment.status==='PAID'&&appointment.status==='CONFIRMED'){
        await db.transaction(tx=>preparePaidAppointmentConsent(tx,localPayment.organizationId,appointment.id));
        await scheduleConfirmedAppointmentAutomations(appointment.id);
        if(appointment.conversationId)await preparePaidConfirmationDraft(localPayment.organizationId,appointment.id,appointment.conversationId);
      }
      return NextResponse.json({received:true});
    }
    if(localPayment.status!=='PENDING')return NextResponse.json({received:true});
    return await applyVerifiedPayment(remote,localPayment,event);
  }finally{
    if(locked){try{await lock.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[lockKey]);lock.release();}catch{lock.release(true);}}
    else lock.release();
  }
}

async function applyVerifiedPayment(payment:SquareVerifiedPayment,localPayment:typeof payments.$inferSelect,event:SquareWebhookEvent){
  if (payment.status === 'COMPLETED') {
    const [pendingAppointment] = await db.select().from(appointments).where(and(
      eq(appointments.id, localPayment.appointmentId),
      eq(appointments.organizationId, localPayment.organizationId),
    )).limit(1);

    if (!pendingAppointment) {
      return NextResponse.json({ received: true });
    }
    if (pendingAppointment.paymentProvider && pendingAppointment.paymentProvider !== 'SQUARE') return NextResponse.json({ received: true });
    if (pendingAppointment.status === 'CONFIRMED' && pendingAppointment.depositStatus === 'PAID' && pendingAppointment.notes?.startsWith(MANUAL_CALENDAR_NOTE_PREFIX)) {
      await db.update(payments).set({status:'PAID',providerPaymentIntentId:payment.id,confirmationMethod:'SQUARE_WEBHOOK',confirmedAt:new Date(),updatedAt:new Date()}).where(and(eq(payments.id,localPayment.id),eq(payments.organizationId,localPayment.organizationId),eq(payments.status,'PENDING')));
      await schedulePaymentConfirmation(pendingAppointment.id);
      return NextResponse.json({ received: true });
    }

    // A quote may already have reserved this slot in Square. Preserve that
    // booking when payment arrives; only unbooked requests need a new claim.
    // Internal scheduling still verifies conflicts under an advisory lock.
    let providerBookingId = pendingAppointment.providerBookingId;
    let providerCustomerId: string | undefined;
    let providerStart = pendingAppointment.startsAt;
    let providerEnd = pendingAppointment.endsAt;
    let canConfirm = pendingAppointment.status === 'PAYMENT_PENDING';

    if (canConfirm && pendingAppointment.serviceId && !providerBookingId) {
      const internalScheduling = await usesInternalScheduling(pendingAppointment.organizationId, pendingAppointment.artistId);
      if (!internalScheduling) {
        const idempotencyKey = crypto.createHash('sha256').update(`deposit-booking:${pendingAppointment.id}`).digest('hex');
        const booking = await createSchedulingBooking(pendingAppointment.organizationId, pendingAppointment.artistId, {
          serviceId: pendingAppointment.serviceId,
          clientId: pendingAppointment.clientId,
          start: pendingAppointment.startsAt.toISOString(),
          idempotencyKey,
        });
        if (booking.status === 'BOOKED') {
          providerBookingId = booking.providerBookingId;
          providerCustomerId = booking.providerCustomerId;
          providerStart = new Date(booking.start);
          providerEnd = new Date(booking.end);
        } else {
          canConfirm = false;
          console.warn(JSON.stringify({
            event: 'square_deposit_slot_lost',
            appointmentId: pendingAppointment.id,
            bookingStatus: booking.status,
            message: booking.message,
          }));
        }
      }
    }

    const [confirmedAppointment] = canConfirm ? await db.transaction(async tx => {
      // Serialize internal claims for this artist/start. External scheduling has
      // already claimed the provider slot above.
      if ((pendingAppointment.schedulingProvider || 'INTERNAL') === 'INTERNAL') {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${pendingAppointment.artistId}:${pendingAppointment.startsAt.toISOString()}`}))`);
        const [conflict] = await tx.select({ id: appointments.id }).from(appointments).where(and(
          eq(appointments.organizationId, pendingAppointment.organizationId),
          eq(appointments.artistId, pendingAppointment.artistId),
          ne(appointments.id, pendingAppointment.id),
          lt(appointments.startsAt, pendingAppointment.endsAt),
          gte(appointments.endsAt, pendingAppointment.startsAt),
          eq(appointments.status, 'CONFIRMED'),
        )).limit(1);
        if (conflict) return [];
      }

      await tx.update(payments).set({ status: 'PAID', providerPaymentIntentId:payment.id, confirmationMethod: 'SQUARE_WEBHOOK', confirmedAt: new Date(), updatedAt: new Date() }).where(and(
        eq(payments.id, localPayment.id),
        eq(payments.status,'PENDING'),
        eq(payments.organizationId, localPayment.organizationId),
      ));

      if (providerCustomerId) {
        await tx.update(clients).set({ providerCustomerId, updatedAt: new Date() }).where(and(
          eq(clients.id, pendingAppointment.clientId),
          eq(clients.organizationId, pendingAppointment.organizationId),
        ));
      }

      const confirmed = await tx.update(appointments).set({
        status: 'CONFIRMED',
        depositStatus: 'PAID',
        holdExpiresAt: null,
        providerBookingId,
        startsAt: providerStart,
        endsAt: providerEnd,
        updatedAt: new Date(),
      }).where(and(
        eq(appointments.id, localPayment.appointmentId),
        eq(appointments.organizationId, localPayment.organizationId),
        eq(appointments.status, 'PAYMENT_PENDING'),
      )).returning();
      return confirmed;
    }) : [];

    if (!confirmedAppointment) {
      // Payment succeeded after another client secured the slot (or the
      // provider rejected it). Keep an explicit state so support can refund or
      // reschedule; never falsely confirm the appointment.
      await db.update(payments).set({ status: 'PAID', providerPaymentIntentId:payment.id, confirmationMethod: 'SQUARE_WEBHOOK', confirmedAt: new Date(), updatedAt: new Date() }).where(and(eq(payments.id,localPayment.id),eq(payments.organizationId,localPayment.organizationId),eq(payments.status,'PENDING')));
      await db.update(appointments).set({ status: 'PAYMENT_RECEIVED_SLOT_UNAVAILABLE', depositStatus: 'PAID', updatedAt: new Date() }).where(and(
        eq(appointments.id, localPayment.appointmentId),
        eq(appointments.organizationId,localPayment.organizationId),
        eq(appointments.status, 'PAYMENT_PENDING'),
      ));
    }

    if(pendingAppointment.status==='CANCELLED')await db.update(appointments).set({depositStatus:'PAID',updatedAt:new Date()}).where(and(eq(appointments.id,localPayment.appointmentId),eq(appointments.organizationId,localPayment.organizationId),eq(appointments.status,'CANCELLED')));

    console.log(
      JSON.stringify({
        event: 'square_deposit_paid',
        squareEventId: event.event_id,
        squarePaymentId: payment.id,
        squareOrderId: payment.order_id,
        appointmentId: localPayment.appointmentId,
        organizationId: localPayment.organizationId,
        transitionedToConfirmed: Boolean(confirmedAppointment),
      }),
    );

    if (confirmedAppointment) {
      // This client won the slot. Cancel all other unpaid intents that overlap
      // it, and disable their Square payment links so they cannot pay later.
      const competing = await db.select({
        appointmentId: appointments.id,
        paymentId: payments.id,
        paymentLinkId: payments.providerCheckoutLinkId,
        conversationId: appointments.conversationId,
        clientId: appointments.clientId,
        startsAt: appointments.startsAt,
        clientPhone: clients.phone,
        clientSmsOptIn: clients.smsOptIn,
        organizationName: organizations.name,
        organizationTimezone: organizations.timezone,
      }).from(appointments)
        .innerJoin(clients, and(
          eq(clients.id, appointments.clientId),
          eq(clients.organizationId, appointments.organizationId),
        ))
        .innerJoin(organizations, eq(organizations.id, appointments.organizationId))
        .leftJoin(payments, and(
        eq(payments.appointmentId, appointments.id),
        eq(payments.status, 'PENDING'),
      )).where(and(
        eq(appointments.organizationId, pendingAppointment.organizationId),
        eq(appointments.artistId, pendingAppointment.artistId),
        ne(appointments.id, pendingAppointment.id),
        lt(appointments.startsAt, pendingAppointment.endsAt),
        gte(appointments.endsAt, pendingAppointment.startsAt),
        eq(appointments.status, 'PAYMENT_PENDING'),
      ));

      if (competing.length) {
        const [connection] = await db.select().from(schedulingConnections).where(and(
          eq(schedulingConnections.organizationId, pendingAppointment.organizationId),
          eq(schedulingConnections.artistId, pendingAppointment.artistId),
          eq(schedulingConnections.provider, 'SQUARE'),
          eq(schedulingConnections.status, 'CONNECTED'),
        )).limit(1);
        const square = connection ? new SquareApiClient(await squareAccessToken(connection)) : null;
        for (const loser of competing) {
          if (square && loser.paymentLinkId) {
            try { await square.deletePaymentLink(loser.paymentLinkId); }
            catch (error) { console.error(JSON.stringify({ event: 'square_competing_payment_link_cancel_failed', appointmentId: loser.appointmentId, reason: error instanceof Error ? error.message : 'UNKNOWN' })); }
          }
          if (loser.paymentId) await db.update(payments).set({ status: 'CANCELED', updatedAt: new Date() }).where(eq(payments.id, loser.paymentId));
          await db.update(appointments).set({ status: 'CANCELED', updatedAt: new Date() }).where(and(eq(appointments.id, loser.appointmentId), eq(appointments.status, 'PAYMENT_PENDING')));
          await cancelAppointmentLifecycleJobs(loser.appointmentId, 'APPOINTMENT_CANCELLED');

          // Tell clients whose unpaid intent lost the race immediately. Their
          // payment link is no longer valid, and no payment was captured.
          let [loserConversation] = loser.conversationId
            ? await db.select().from(conversations).where(and(
                eq(conversations.id, loser.conversationId),
                eq(conversations.organizationId, pendingAppointment.organizationId),
              )).limit(1)
            : [];

          // Test resets and conversation cleanup can leave an appointment
          // pointing at a deleted conversation. Fall back to the client's
          // current open SMS conversation so the slot-taken notice is not lost.
          if (!loserConversation) {
            [loserConversation] = await db.select().from(conversations).where(and(
              eq(conversations.organizationId, pendingAppointment.organizationId),
              eq(conversations.artistId, pendingAppointment.artistId),
              eq(conversations.clientId, loser.clientId),
              eq(conversations.channel, 'SMS'),
              eq(conversations.status, 'OPEN'),
            )).orderBy(desc(conversations.createdAt)).limit(1);
          }

          if (loserConversation) {
            const timeZone = loser.organizationTimezone || 'UTC';
            const lostTime = new Intl.DateTimeFormat('en-US', {
              timeZone,
              month: 'long',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            }).format(loser.startsAt);
            const body = `${loser.organizationName}: The ${lostTime} appointment was just booked by another client, so your deposit link is no longer active. No payment was taken. I can help you find another available time. What day or time works best for you?`;
            const now = new Date();

            if (loserConversation.channel === 'WEB') {
              await db.insert(messages).values({
                conversationId: loserConversation.id,
                senderType: 'AI',
                role: 'assistant',
                content: body,
                metadata: {
                  provider: 'square',
                  source: 'square_slot_taken',
                  appointmentId: loser.appointmentId,
                  winningAppointmentId: pendingAppointment.id,
                },
              });
              await db.update(conversations).set({ lastMessageAt: now, updatedAt: now }).where(eq(conversations.id, loserConversation.id));
            } else if (loserConversation.channel === 'SMS' && loser.clientSmsOptIn && loser.clientPhone) {
              try {
                const sent = await sendStudioSms({
                  organizationId: pendingAppointment.organizationId,
                  artistId: pendingAppointment.artistId,
                  to: loser.clientPhone,
                  body,
                });
                await db.insert(messages).values({
                  conversationId: loserConversation.id,
                  senderType: 'AI',
                  role: 'assistant',
                  content: body,
                  externalMessageId: sent.sid,
                  metadata: {
                    provider: 'twilio',
                    status: sent.status,
                    studioPhone: sent.studioPhone,
                    source: 'square_slot_taken',
                    appointmentId: loser.appointmentId,
                    winningAppointmentId: pendingAppointment.id,
                  },
                });
                await db.update(conversations).set({ lastMessageAt: now, updatedAt: now }).where(eq(conversations.id, loserConversation.id));
              } catch (error) {
                console.error(JSON.stringify({
                  event: 'square_slot_taken_notification_failed',
                  appointmentId: loser.appointmentId,
                  conversationId: loserConversation.id,
                  reason: error instanceof Error ? error.message : 'UNKNOWN',
                }));
              }
            } else {
              console.log(JSON.stringify({
                event: 'square_slot_taken_notification_skipped',
                appointmentId: loser.appointmentId,
                conversationId: loserConversation.id,
                channel: loserConversation.channel,
              }));
            }
          }
        }
      }

      // Keep payment accounting committed if consent preparation needs a retry.
      await db.transaction(tx=>preparePaidAppointmentConsent(tx,localPayment.organizationId,confirmedAppointment.id));
      await scheduleConfirmedAppointmentAutomations(confirmedAppointment.id);

      if (confirmedAppointment.notes?.startsWith(MANUAL_CALENDAR_NOTE_PREFIX)) {
        await schedulePaymentConfirmation(confirmedAppointment.id);
      }
      const [details] = await db
        .select({
          artistId: appointments.artistId,
          clientId: appointments.clientId,
          conversationId: appointments.conversationId,
          startsAt: appointments.startsAt,
          depositCents: appointments.depositCents,
          serviceName: services.name,
          clientPhone: clients.phone,
          clientSmsOptIn: clients.smsOptIn,
          organizationName: organizations.name,
          organizationTimezone: organizations.timezone,
        })
        .from(appointments)
        .innerJoin(
          clients,
          and(
            eq(clients.id, appointments.clientId),
            eq(clients.organizationId, appointments.organizationId),
          ),
        )
        .innerJoin(
          organizations,
          eq(organizations.id, appointments.organizationId),
        )
        .leftJoin(services, and(eq(services.id, appointments.serviceId), eq(services.organizationId, appointments.organizationId)))
        .where(
          and(
            eq(appointments.id, localPayment.appointmentId),
            eq(appointments.organizationId, localPayment.organizationId),
          ),
        )
        .limit(1);

      if (details && !confirmedAppointment.notes?.startsWith(MANUAL_CALENDAR_NOTE_PREFIX)) {
        const timezone = details.organizationTimezone || 'UTC';

        const confirmationBody = paidAppointmentReply(details.organizationName,details.startsAt,timezone);

        // Route the asynchronous confirmation back to the exact conversation
        // that created the appointment. This avoids guessing between WEB, SMS,
        // and future social channels for the same client.
        let [originConversation] = details.conversationId
          ? await db
              .select()
              .from(conversations)
              .where(
                and(
                  eq(conversations.id, details.conversationId),
                  eq(conversations.organizationId, localPayment.organizationId),
                ),
              )
              .limit(1)
          : [];

        // If the originating conversation was deleted (for example during a
        // test reset), route the confirmation to this client's newest open SMS
        // conversation instead of silently dropping a successful-payment notice.
        if (!originConversation && details.clientPhone) {
          [originConversation] = await db
            .select()
            .from(conversations)
            .where(
              and(
                eq(conversations.organizationId, localPayment.organizationId),
                eq(conversations.artistId, details.artistId),
                eq(conversations.clientId, details.clientId),
                eq(conversations.channel, 'SMS'),
                eq(conversations.status, 'OPEN'),
              ),
            )
            .orderBy(desc(conversations.createdAt))
            .limit(1);
        }

        const draftConfirmation=originConversation?await preparePaidConfirmationDraft(localPayment.organizationId,confirmedAppointment.id,originConversation.id):{draftMode:false};
        if(draftConfirmation.draftMode){
          // Review in the existing Reply panel. Never bypass draft mode from a webhook.
        } else if (originConversation?.channel === 'WEB') {
          const now = new Date();

          await db.insert(messages).values({
            conversationId: originConversation.id,
            senderType: 'AI',
            role: 'assistant',
            content: confirmationBody,
            metadata: {
              provider: 'square',
              source: 'square_deposit_confirmation',
              appointmentId: localPayment.appointmentId,
            },
          });

          await db
            .update(conversations)
            .set({ lastMessageAt: now, updatedAt: now })
            .where(eq(conversations.id, originConversation.id));

          console.log(
            JSON.stringify({
              event: 'square_deposit_confirmation_web',
              appointmentId: localPayment.appointmentId,
              conversationId: originConversation.id,
            }),
          );
        } else if (originConversation?.channel === 'SMS') {
          if (!details.clientSmsOptIn || !details.clientPhone) {
            console.log(
              JSON.stringify({
                event: 'square_deposit_confirmation_sms_skipped',
                appointmentId: localPayment.appointmentId,
                conversationId: originConversation.id,
                reason: !details.clientSmsOptIn
                  ? 'CLIENT_NOT_OPTED_IN'
                  : 'CLIENT_HAS_NO_PHONE',
              }),
            );
          } else {
            try {
              const sent = await sendStudioSms({
                organizationId: localPayment.organizationId,
                artistId: details.artistId,
                to: details.clientPhone,
                body: confirmationBody,
              });
              const now = new Date();

              await db.insert(messages).values({
                conversationId: originConversation.id,
                senderType: 'AI',
                role: 'assistant',
                content: confirmationBody,
                externalMessageId: sent.sid,
                metadata: {
                  provider: 'twilio',
                  status: sent.status,
                  studioPhone: sent.studioPhone,
                  source: 'square_deposit_confirmation',
                  appointmentId: localPayment.appointmentId,
                },
              });

              await db
                .update(conversations)
                .set({ lastMessageAt: now, updatedAt: now })
                .where(eq(conversations.id, originConversation.id));

              console.log(
                JSON.stringify({
                  event: 'square_deposit_confirmation_sent',
                  appointmentId: localPayment.appointmentId,
                  conversationId: originConversation.id,
                  messageSid: sent.sid,
                }),
              );
            } catch (error) {
              // The payment and appointment are already confirmed. A Twilio
              // problem must not cause Square to retry the financial webhook.
              console.error(
                JSON.stringify({
                  event: 'square_deposit_confirmation_failed',
                  appointmentId: localPayment.appointmentId,
                  conversationId: originConversation.id,
                  reason: error instanceof Error ? error.message : 'UNKNOWN',
                }),
              );
            }
          }
        } else {
          console.log(
            JSON.stringify({
              event: 'square_deposit_confirmation_channel_skipped',
              appointmentId: localPayment.appointmentId,
              conversationId: details.conversationId,
              channel: originConversation?.channel ?? null,
              reason: details.conversationId
                ? 'UNSUPPORTED_OR_MISSING_CONVERSATION'
                : 'APPOINTMENT_HAS_NO_CONVERSATION',
            }),
          );
        }
      }
    }
  }

  if (payment.status === 'FAILED') {
    await db
      .update(payments)
      .set({
        status: 'FAILED',
        providerPaymentIntentId:payment.id,
        updatedAt: new Date(),
      })
      .where(and(eq(payments.id,localPayment.id),eq(payments.organizationId,localPayment.organizationId),eq(payments.status,'PENDING')));
  }

  if (payment.status === 'CANCELED') {
    await db
      .update(payments)
      .set({
        status: 'CANCELED',
        providerPaymentIntentId:payment.id,
        updatedAt: new Date(),
      })
      .where(and(eq(payments.id,localPayment.id),eq(payments.organizationId,localPayment.organizationId),eq(payments.status,'PENDING')));
  }

  return NextResponse.json({ received: true });
}

export async function POST(request:NextRequest){
 try{return await handleWebhook(request);}catch{
  console.error('Square payment webhook reconciliation failed.');
  return NextResponse.json({error:'Square payment reconciliation pending.'},{status:503});
 }
}
