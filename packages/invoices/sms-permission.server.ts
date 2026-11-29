import {and,eq,sql} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {clients,conversationEvents,conversations,messages,studioInvoices} from '@/packages/db/src/schema';
import {hasStudioSmsOptOutHistory} from '@/packages/consent/server';
import {normalizePhone} from '@/packages/consent';
import {INVOICE_SMS_PERMISSION_TEXT,INVOICE_SMS_PERMISSION_METHODS,INVOICE_SEND_PERMISSION_TEXT} from './sms-permission';
type Scope={organizationId:string;artistId:string;clientId:string;phone:string;invoiceId:string};
export async function hasInvoiceSmsPermission(scope:Scope){
 const [event]=await db.select({id:conversationEvents.id}).from(conversationEvents)
 .innerJoin(conversations,and(eq(conversations.id,conversationEvents.conversationId),eq(conversations.organizationId,conversationEvents.organizationId)))
 .innerJoin(studioInvoices,and(eq(studioInvoices.id,scope.invoiceId),eq(studioInvoices.organizationId,conversations.organizationId),eq(studioInvoices.artistId,conversations.artistId),eq(studioInvoices.clientId,conversations.clientId)))
 .innerJoin(clients,and(eq(clients.id,conversations.clientId),eq(clients.organizationId,conversations.organizationId)))
 .where(and(eq(conversationEvents.organizationId,scope.organizationId),eq(conversations.artistId,scope.artistId),eq(conversations.clientId,scope.clientId),eq(conversations.channel,'SMS'),eq(clients.phone,scope.phone),sql`${clients.smsConsentStatus} <> 'OPTED_OUT'`,eq(studioInvoices.status,'OPEN'),eq(conversationEvents.action,'INVOICE_SMS_PERMISSION_RECORDED'),sql`${conversationEvents.userId} IS NOT NULL`,sql`${conversationEvents.details}->>'invoiceId' = ${scope.invoiceId}`,sql`${conversationEvents.details}->>'phone' = ${scope.phone}`,sql`${conversationEvents.details}->>'confirmed' = 'true'`,sql`${conversationEvents.details}->>'version' = '1'`,sql`NOT EXISTS (SELECT 1 FROM ${messages} sm JOIN ${conversations} sc ON sc.id=sm.conversation_id WHERE sc.organization_id=${scope.organizationId} AND sc.client_id=${scope.clientId} AND sc.channel='SMS' AND sm.sender_type='CLIENT' AND upper(btrim(sm.content)) IN ('STOP','UNSUBSCRIBE','CANCEL','END','QUIT'))`)).limit(1);
 return Boolean(event);
}
export async function recordInvoiceSmsPermission(row:typeof studioInvoices.$inferSelect,userId:string,input:{phone:string;method:typeof INVOICE_SMS_PERMISSION_METHODS[number];confirmed:true}){
 if(!input.confirmed||!INVOICE_SMS_PERMISSION_METHODS.includes(input.method))throw Error('Confirm the transaction permission and collection method.');
 if(!row.clientId||!['DRAFT','OPEN'].includes(row.status))throw Error('Choose an open invoice or draft with a saved client.');
 const phone=normalizePhone(input.phone);
 await db.transaction(async tx=>{
  // Same lock as STOP/reconsent: recording permission cannot reverse an opt-out.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`public-intake:${row.organizationId}:${phone}`},0))`);
  const [client]=await tx.select().from(clients).where(and(eq(clients.id,row.clientId!),eq(clients.organizationId,row.organizationId),eq(clients.phone,phone)));
  if(!client)throw Error('The client phone changed. Review the invoice before texting.');
  if(client.smsConsentStatus==='OPTED_OUT'||await hasStudioSmsOptOutHistory({organizationId:row.organizationId,clientId:client.id}))throw Error('The client has opted out. Ask them to resubscribe before texting; staff cannot override STOP.');
  if(await hasInvoiceSmsPermission({organizationId:row.organizationId,artistId:row.artistId,clientId:client.id,phone,invoiceId:row.id}))return;
  const [existing]=await tx.select().from(conversations).where(and(eq(conversations.organizationId,row.organizationId),eq(conversations.artistId,row.artistId),eq(conversations.clientId,client.id),eq(conversations.channel,'SMS'),eq(conversations.status,'OPEN'))).limit(1);
  const conversation=existing||(await tx.insert(conversations).values({organizationId:row.organizationId,artistId:row.artistId,clientId:client.id,channel:'SMS',status:'OPEN',aiEnabled:false}).returning())[0];
  await tx.insert(conversationEvents).values({organizationId:row.organizationId,conversationId:conversation.id,userId,action:'INVOICE_SMS_PERMISSION_RECORDED',details:{invoiceId:row.id,phone,method:input.method,confirmed:true,version:1,purpose:'INVOICE_ONLY',confirmation:input.method==='SEND_ACTION'?'SEND_ACTION':'EXPLICIT_ATTESTATION',attestation:input.method==='SEND_ACTION'?INVOICE_SEND_PERMISSION_TEXT:INVOICE_SMS_PERMISSION_TEXT}});
 });
}
