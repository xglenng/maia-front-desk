import 'server-only';
import {and,desc,eq,sql} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {appointments,artists,conversations,conversationEvents,messages,organizations} from '@/packages/db/src/schema';
import {draftDetailsSchema,effectiveReplyMode} from './draft-policy';
import {paidAppointmentReply} from './booking-reply';
/** Financial callbacks may prepare an unsent draft even when the invoice was the last outgoing message. */
export async function preparePaidConfirmationDraft(organizationId:string,appointmentId:string,conversationId:string){
 return db.transaction(async tx=>{
  let [appointment]=await tx.select().from(appointments).where(and(eq(appointments.id,appointmentId),eq(appointments.organizationId,organizationId)));
  if(!appointment)return {draftMode:false,prepared:false};
  const [artist]=await tx.select().from(artists).where(and(eq(artists.id,appointment.artistId),eq(artists.organizationId,organizationId))).for('update');
  const [conversation]=await tx.select().from(conversations).where(and(eq(conversations.id,conversationId),eq(conversations.organizationId,organizationId),eq(conversations.artistId,appointment.artistId),eq(conversations.clientId,appointment.clientId))).for('update');
  if(!artist||!conversation)return {draftMode:false,prepared:false};
  if(effectiveReplyMode(conversation.aiReplyMode,artist.aiMode,artist.requiresSupervisorApproval)!=='DRAFT')return {draftMode:false,prepared:false};
  const [current]=await tx.select().from(appointments).where(and(eq(appointments.id,appointment.id),eq(appointments.organizationId,organizationId))).for('update');
  if(!current)return {draftMode:true,prepared:false};appointment=current;
  if(appointment.status!=='CONFIRMED'||appointment.depositStatus!=='PAID'||!conversation.aiEnabled||conversation.status==='CLOSED'||conversation.status==='HUMAN_TAKEOVER')return {draftMode:true,prepared:false};
  const [existing]=await tx.select({id:conversationEvents.id}).from(conversationEvents).where(and(eq(conversationEvents.organizationId,organizationId),eq(conversationEvents.conversationId,conversation.id),eq(conversationEvents.action,'AI_DRAFT_CREATED'),sql`${conversationEvents.details}->'paidConfirmation'->>'appointmentId' = ${appointmentId}`,sql`${conversationEvents.details}->'paidConfirmation'->>'scheduleRevision' = ${String(appointment.scheduleRevision)}`)).limit(1);
  if(existing)return {draftMode:true,prepared:false};
  const [latest]=await tx.select({details:conversationEvents.details}).from(conversationEvents).where(and(eq(conversationEvents.organizationId,organizationId),eq(conversationEvents.conversationId,conversation.id),eq(conversationEvents.action,'AI_DRAFT_CREATED'))).orderBy(desc(conversationEvents.createdAt),desc(conversationEvents.id)).limit(1);
  const pending=draftDetailsSchema.safeParse(latest?.details);
  if(pending.success&&pending.data.inboundVersion===conversation.inboundVersion&&['PENDING','SENDING','REVIEW_REQUIRED'].includes(pending.data.status))return {draftMode:true,prepared:false};
  const [source]=await tx.select({id:messages.id}).from(messages).where(and(eq(messages.conversationId,conversation.id),eq(messages.senderType,'CLIENT'),eq(messages.role,'user'))).orderBy(desc(messages.createdAt),desc(messages.id)).limit(1);
  if(!source)return {draftMode:true,prepared:false};
  const [organization]=await tx.select().from(organizations).where(eq(organizations.id,organizationId));
  const details=draftDetailsSchema.parse({body:paidAppointmentReply(organization?.name||'Studio',appointment.startsAt,organization?.timezone||'UTC'),inboundVersion:conversation.inboundVersion,sourceMessageId:source.id,status:'PENDING',paidConfirmation:{appointmentId,scheduleRevision:appointment.scheduleRevision}});
  await tx.insert(conversationEvents).values({organizationId,conversationId:conversation.id,action:'AI_DRAFT_CREATED',details});
  return {draftMode:true,prepared:true};
 });
}
