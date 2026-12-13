import {studioFeatures} from '@/packages/billing/features.server';
import 'server-only';
import {and,desc,eq,isNull} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {artists,clients,conversations,messages,organizations,services,externalWaiverForms,conversationEvents} from '@/packages/db/src/schema';
import type {ConsentDatabase} from './versions.server';
import {isConsentService,consentFormMatchesService} from './selection';
import type {MaiaAgentContext} from '@/packages/ai/src/context-policy';
import {parseClientBirthDate,BIRTH_DATE_REQUEST} from './birth-date-policy';
export {BIRTH_DATE_REQUEST};

export async function bookingNeedsBirthDate(database:ConsentDatabase,ctx:Pick<MaiaAgentContext,'organizationId'|'artistId'|'clientId'>,serviceId:string){
 if(!(await studioFeatures(ctx.organizationId)).consentForms)return false;
 const [row]=await database.select({birthDate:clients.dateOfBirth,enabled:organizations.consentFormsEnabled,artistEnabled:artists.appointmentWaiverSendEnabled,serviceType:services.serviceType}).from(clients)
  .innerJoin(organizations,eq(organizations.id,clients.organizationId))
  .innerJoin(artists,and(eq(artists.organizationId,clients.organizationId),eq(artists.id,ctx.artistId)))
  .innerJoin(services,and(eq(services.organizationId,clients.organizationId),eq(services.artistId,artists.id),eq(services.id,serviceId)))
  .where(and(eq(clients.id,ctx.clientId),eq(clients.organizationId,ctx.organizationId))).limit(1);
 if(!row)throw Error('Booking client or service not found.');
 if(row.birthDate||!row.enabled||!row.artistEnabled||!isConsentService(row.serviceType))return false;
 const forms=await database.select().from(externalWaiverForms).where(and(eq(externalWaiverForms.organizationId,ctx.organizationId),eq(externalWaiverForms.active,true)));
 const applicable=forms.filter(f=>(!f.artistId||f.artistId===ctx.artistId)&&consentFormMatchesService(f,serviceId,row.serviceType));
 return applicable.some(f=>f.audience==='ADULT'||f.audience==='MINOR')&&!applicable.some(f=>f.audience==='ANY');
}

/** Save only an explicit response to an actually sent birth-date question, never model arguments. */
export async function recordClientBirthDateReply(ctx:MaiaAgentContext){
 return db.transaction(async tx=>{
  const [conversation]=await tx.select().from(conversations).where(and(eq(conversations.id,ctx.conversationId),eq(conversations.organizationId,ctx.organizationId),eq(conversations.artistId,ctx.artistId),eq(conversations.clientId,ctx.clientId))).for('update');
  if(!conversation||!conversation.aiEnabled||conversation.status!=='OPEN')return false;
  const recent=await tx.select().from(messages).where(eq(messages.conversationId,conversation.id)).orderBy(desc(messages.createdAt),desc(messages.id)).limit(2);
  const [reply,question]=recent;const meta=question?.metadata as {status?:string}|null;
  if(reply?.senderType!=='CLIENT'||reply.role!=='user'||question?.role!=='assistant'||!['ARTIST','AI','SYSTEM'].includes(question.senderType)||!(question.externalMessageId||['sent','delivered','read'].includes(meta?.status||''))||!/date of birth/i.test(question.content)||!/YYYY-MM-DD/.test(question.content))return false;
  const birthDate=parseClientBirthDate(reply.content);if(!birthDate)return false;
  const [saved]=await tx.update(clients).set({dateOfBirth:birthDate,updatedAt:new Date()}).where(and(eq(clients.id,ctx.clientId),eq(clients.organizationId,ctx.organizationId),isNull(clients.dateOfBirth))).returning({id:clients.id});
  if(!saved)return false;
  await tx.insert(conversationEvents).values({organizationId:ctx.organizationId,conversationId:ctx.conversationId,action:'CLIENT_BIRTH_DATE_RECORDED',details:{sourceMessageId:reply.id}});
  return true;
 });
}
