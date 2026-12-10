import 'server-only';
import {and,desc,eq,sql} from 'drizzle-orm';
import {db} from '@db/index';
import {appointments,artists,clients,conversationEvents,conversations,messages,organizations} from '@db/schema';
import {draftDetailsSchema,effectiveReplyMode} from './draft-policy';
import {isGoogleReviewUrl} from '@/packages/automations/lifecycle-policy';

type Executor=typeof db|Parameters<Parameters<typeof db.transaction>[0]>[0];
export type ReviewFollowup={appointmentId:string;completedAt:string;reviewUrl:string;reviewMessage:string};
export async function validReviewFollowup(executor:Executor,organizationId:string,conversationId:string,review:ReviewFollowup){
 const [row]=await executor.select({appointment:appointments,artist:artists,client:clients,conversation:conversations}).from(appointments)
  .innerJoin(artists,and(eq(artists.id,appointments.artistId),eq(artists.organizationId,appointments.organizationId)))
  .innerJoin(clients,and(eq(clients.id,appointments.clientId),eq(clients.organizationId,appointments.organizationId)))
  .innerJoin(conversations,and(eq(conversations.organizationId,appointments.organizationId),eq(conversations.artistId,appointments.artistId),eq(conversations.clientId,appointments.clientId)))
  .where(and(eq(appointments.id,review.appointmentId),eq(appointments.organizationId,organizationId),eq(conversations.id,conversationId))).limit(1);
 return Boolean(row&&row.appointment.status==='COMPLETED'&&row.appointment.completedAt?.toISOString()===review.completedAt&&!row.artist.deactivatedAt&&row.artist.receptionistEnabled&&row.artist.reviewFollowupEnabled&&row.artist.googleReviewUrl===review.reviewUrl&&row.artist.reviewFollowupMessage?.trim()===review.reviewMessage&&isGoogleReviewUrl(review.reviewUrl)&&row.client.phone&&row.client.smsOptIn&&row.client.smsConsentStatus!=='OPTED_OUT'&&row.conversation.aiEnabled&&row.conversation.status==='OPEN'&&row.conversation.channel==='SMS');
}

// A completion follow-up is not a reply to the most recent outbound message.
// Store an unsent draft; the artist must still explicitly review and send it.
export async function prepareReviewFollowupDraft(organizationId:string,appointmentId:string,completedAt:string){
 return db.transaction(async tx=>{
  const [appointment]=await tx.select().from(appointments).where(and(eq(appointments.id,appointmentId),eq(appointments.organizationId,organizationId)));
  if(!appointment)return {draftMode:true,prepared:false,code:'APPOINTMENT_COMPLETION_STALE'};
  const [artist]=await tx.select().from(artists).where(and(eq(artists.id,appointment.artistId),eq(artists.organizationId,organizationId))).for('update');
  if(!artist||artist.deactivatedAt||!artist.receptionistEnabled)return {draftMode:true,prepared:false,code:'ARTIST_DISABLED'};
  const [origin]=appointment.conversationId?await tx.select().from(conversations).where(and(eq(conversations.id,appointment.conversationId),eq(conversations.organizationId,organizationId),eq(conversations.artistId,appointment.artistId),eq(conversations.clientId,appointment.clientId))).for('update'):[];
  if(origin&&(!origin.aiEnabled||origin.status!=='OPEN'))return {draftMode:true,prepared:false,code:'CONVERSATION_PAUSED'};
  let [conversation]=await tx.select().from(conversations).where(and(eq(conversations.organizationId,organizationId),eq(conversations.artistId,appointment.artistId),eq(conversations.clientId,appointment.clientId),eq(conversations.channel,'SMS'),origin?.channel==='SMS'?eq(conversations.id,origin.id):undefined)).orderBy(desc(conversations.createdAt)).limit(1).for('update');
  if(conversation&&(!conversation.aiEnabled||conversation.status!=='OPEN'))return {draftMode:true,prepared:false,code:'CONVERSATION_PAUSED'};
  if(effectiveReplyMode(conversation?.aiReplyMode||origin?.aiReplyMode,artist.aiMode,artist.requiresSupervisorApproval)!=='DRAFT')return {draftMode:false,prepared:false};
  if(!conversation){
   [conversation]=await tx.insert(conversations).values({organizationId,artistId:artist.id,clientId:appointment.clientId,channel:'SMS',status:'OPEN',aiEnabled:true,aiReplyMode:'DRAFT',lastMessageAt:new Date()}).returning();
  }
  const marker:ReviewFollowup={appointmentId,completedAt,reviewUrl:artist.googleReviewUrl||'',reviewMessage:artist.reviewFollowupMessage?.trim()||''};
  if(!await validReviewFollowup(tx,organizationId,conversation.id,marker))return {draftMode:true,prepared:false,code:'REVIEW_NO_LONGER_ELIGIBLE'};
  const [existing]=await tx.select({id:conversationEvents.id}).from(conversationEvents).where(and(eq(conversationEvents.organizationId,organizationId),eq(conversationEvents.conversationId,conversation.id),eq(conversationEvents.action,'AI_DRAFT_CREATED'),sql`${conversationEvents.details}->'reviewFollowup'->>'appointmentId' = ${appointmentId}`,sql`${conversationEvents.details}->'reviewFollowup'->>'completedAt' = ${completedAt}`)).limit(1);
  if(existing)return {draftMode:true,prepared:true,code:'REVIEW_DRAFT_READY'};
  const [latest]=await tx.select({details:conversationEvents.details}).from(conversationEvents).where(and(eq(conversationEvents.organizationId,organizationId),eq(conversationEvents.conversationId,conversation.id),eq(conversationEvents.action,'AI_DRAFT_CREATED'))).orderBy(desc(conversationEvents.createdAt),desc(conversationEvents.id)).limit(1);
  const pending=draftDetailsSchema.safeParse(latest?.details);
  if(pending.success&&pending.data.inboundVersion===conversation.inboundVersion&&['PENDING','SENDING','REVIEW_REQUIRED'].includes(pending.data.status))return {draftMode:true,prepared:false,code:'REVIEW_DRAFT_BUSY'};
  const [source]=await tx.select({id:messages.id}).from(messages).where(and(eq(messages.conversationId,conversation.id),eq(messages.senderType,'CLIENT'),eq(messages.role,'user'))).orderBy(desc(messages.createdAt),desc(messages.id)).limit(1);
  const [organization]=await tx.select({name:organizations.name}).from(organizations).where(eq(organizations.id,organizationId));
  // Use settings reread under the artist lock, rather than a potentially stale body.
  const details=draftDetailsSchema.parse({body:`${organization?.name||'Studio'}: ${marker.reviewMessage}\n${marker.reviewUrl}`,sourceMessageId:source?.id||appointment.id,inboundVersion:conversation.inboundVersion,status:'PENDING',reviewFollowup:marker});
  await tx.insert(conversationEvents).values({organizationId,conversationId:conversation.id,action:'AI_DRAFT_CREATED',details});
  return {draftMode:true,prepared:true,code:'REVIEW_DRAFT_READY'};
 });
}
