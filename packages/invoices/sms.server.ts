import {createShortInvoiceShareUrl} from './short-share.server';
import {hasInvoiceSmsPermission} from './sms-permission.server';
import {artistClientsReady} from '@/packages/studio/artist-clients.server';
import {invoiceFields} from './fields';
import {invoiceDeadlineText} from './input';
import {and,eq,sql} from 'drizzle-orm';
import {db,pool} from '@/packages/db/src';
import {clients,conversations,messages,studioInvoices,organizations} from '@/packages/db/src/schema';
import {hasScopedSmsConsent,hasStudioSmsOptOutHistory} from '@/packages/consent/server';
import {assertStudioSmsReady,sendStudioSms,StudioSmsUnavailableError} from '@/packages/integrations/studio-sms';
import {invoiceSmsPaymentUrl} from './share-token.server';
import {type InvoiceDelivery} from './delivery';
export async function invoiceClient(organizationId:string,artistId:string,clientId:string,studioWide=false){
 // The caller authorizes the artist; clients remain isolated to this studio.
 const hasArtistClients=await artistClientsReady();
 const found=await pool.query(`SELECT c.id FROM clients c WHERE c.id=$1 AND c.organization_id=$2 AND ($4::boolean ${hasArtistClients ? "OR EXISTS(SELECT 1 FROM artist_clients ac WHERE ac.client_id=c.id AND ac.organization_id=c.organization_id AND ac.artist_id=$3)" : ""} OR EXISTS(SELECT 1 FROM appointments a WHERE a.client_id=c.id AND a.organization_id=c.organization_id AND a.artist_id=$3) OR EXISTS(SELECT 1 FROM conversations v WHERE v.client_id=c.id AND v.organization_id=c.organization_id AND v.artist_id=$3 AND v.channel<>'WEB_TEST') OR EXISTS(SELECT 1 FROM studio_invoices i WHERE i.client_id=c.id AND i.organization_id=c.organization_id AND i.artist_id=$3))`,[clientId,organizationId,artistId,studioWide]);
 return Boolean(found.rowCount);
}
export async function invoiceSmsEligibility(row:typeof studioInvoices.$inferSelect,allowPreviouslySent=false){
 const result={phone:null as string|null,consent:false,eligible:false,canRecordTransactionPermission:false,reason:''};
 if(!row.clientId||!await invoiceClient(row.organizationId,row.artistId,row.clientId,true))return {...result,reason:'Select an existing client before sending by SMS.'};
 const [client]=await db.select().from(clients).where(and(eq(clients.id,row.clientId),eq(clients.organizationId,row.organizationId)));
 if(!client?.phone)return {...result,reason:'Add the client’s phone number before sending.'};
 result.phone=client.phone;
 if(client.smsConsentStatus==='OPTED_OUT')return {...result,reason:'The client opted out of SMS. They can text START to the artist’s number to opt back in.'};
 result.canRecordTransactionPermission=!await hasStudioSmsOptOutHistory({organizationId:row.organizationId,clientId:client.id});
 result.consent=await hasScopedSmsConsent({organizationId:row.organizationId,artistId:row.artistId,clientId:client.id,phone:client.phone})||await hasInvoiceSmsPermission({organizationId:row.organizationId,artistId:row.artistId,clientId:client.id,phone:client.phone,invoiceId:row.id});
 if(!result.consent)return {...result,reason:'Record the client’s permission to receive this invoice by text, or use an existing SMS opt-in.'};
 if(row.status!=='OPEN'||!invoiceSmsPaymentUrl(row))return {...result,reason:'Create an open invoice payment link before sending.'};
 if(row.smsStatus==='SENT'&&!allowPreviouslySent)return {...result,reason:'This invoice was already submitted by SMS. Check delivery in Inbox.'};
 if(row.smsStatus!=='NOT_SENT'&&!(allowPreviouslySent&&row.smsStatus==='SENT'))return {...result,reason:'SMS delivery needs review in Inbox or with the provider before sending again.'};
 try{
  await assertStudioSmsReady({organizationId:row.organizationId,artistId:row.artistId,clientId:client.id,phone:client.phone,invoiceId:row.id});
 }catch(error){
  if(!(error instanceof StudioSmsUnavailableError))throw error;
  return {...result,reason:error.code==='SMS_CONSENT_MISSING'?'SMS consent changed. Refresh the invoice and obtain current consent before sending.':`${error.message} Check the artist’s SMS setup.`};
 }
 return {...result,eligible:true,reason:''};
}
export async function sendInvoiceSms(row:typeof studioInvoices.$inferSelect,sender=sendStudioSms,delivery:InvoiceDelivery,resendRequestId?:string){
 if(resendRequestId){
  const [prior]=await db.select({id:messages.id}).from(messages).innerJoin(conversations,eq(conversations.id,messages.conversationId)).where(and(eq(conversations.organizationId,row.organizationId),eq(conversations.artistId,row.artistId),sql`${messages.metadata}->>'invoiceId' = ${row.id}`,sql`${messages.metadata}->>'invoiceDeliveryRequestId' = ${resendRequestId}`)).limit(1);
  if(prior)return {invoice:row,message:'Invoice SMS was already submitted for this resend request.'};
 }
 if(row.smsStatus==='SENT'&&!resendRequestId)return {invoice:row,message:'Invoice SMS was already submitted. Check its delivery in Inbox.'};
 if(row.smsStatus!=='NOT_SENT'&&!(resendRequestId&&row.smsStatus==='SENT'))throw Error('SMS delivery needs review before sending again.');
 if(row.status!=='OPEN'||!row.clientId||!invoiceSmsPaymentUrl(row))throw Error('Select an existing client and create an open invoice link first.');
 const eligibility=await invoiceSmsEligibility(row,Boolean(resendRequestId));
 if(!eligibility.eligible||!eligibility.phone)throw Error(eligibility.reason);
 const client={id:row.clientId,phone:eligibility.phone};
 const [studio]=await db.select({name:organizations.name,publicName:organizations.publicName,timeZone:organizations.timezone}).from(organizations).where(eq(organizations.id,row.organizationId)).limit(1);
 const studioName=(studio?.publicName?.trim()||studio?.name||'Your studio').replace(/[\r\n\u0000-\u001f]/g,' ').slice(0,160);
 const shareUrl=createShortInvoiceShareUrl({...row,hostedUrl:delivery.paymentUrl});
 const body=`${studioName}: Your invoice for $${(delivery.amountRemaining/100).toFixed(2)} is ready.${invoiceDeadlineText(delivery.dueAt,studio?.timeZone||'UTC')}\n\n${shareUrl}\n\nReply STOP to opt out.`;
 const [claimed]=await db.update(studioInvoices).set({smsStatus:'SENDING',updatedAt:new Date()}).where(and(eq(studioInvoices.id,row.id),eq(studioInvoices.organizationId,row.organizationId),eq(studioInvoices.smsStatus,row.smsStatus))).returning(invoiceFields);
 if(!claimed)throw Error('SMS send already started. Check delivery before sending again.');
 let sid:string|undefined;
 try{
  const result=await sender({organizationId:row.organizationId,artistId:row.artistId,to:client.phone,body,useAssignedNumber:true,invoiceId:row.id});sid=result.sid;if(typeof sid!=='string'||!sid)throw Error('SMS provider did not confirm acceptance.');
  const invoice=await db.transaction(async tx=>{
   const [existing]=await tx.select().from(conversations).where(and(eq(conversations.organizationId,row.organizationId),eq(conversations.artistId,row.artistId),eq(conversations.clientId,client.id),eq(conversations.channel,'SMS'),eq(conversations.status,'OPEN'))).limit(1);
   const conversation=existing||(await tx.insert(conversations).values({organizationId:row.organizationId,artistId:row.artistId,clientId:client.id,channel:'SMS',status:'OPEN',aiEnabled:false,lastMessageAt:new Date()}).returning())[0];
   await tx.insert(messages).values({conversationId:conversation.id,senderType:'ARTIST',role:'assistant',content:body,externalMessageId:sid,metadata:{provider:'twilio',status:result.status,studioPhone:result.studioPhone,invoiceId:row.id,...(resendRequestId?{invoiceDeliveryRequestId:resendRequestId}:{})}});
   return (await tx.update(studioInvoices).set({smsStatus:'SENT',smsProviderId:sid,updatedAt:new Date()}).where(and(eq(studioInvoices.id,row.id),eq(studioInvoices.organizationId,row.organizationId))).returning(invoiceFields))[0];
  });return {invoice,message:`Invoice submitted to the SMS provider. Delivery is not yet confirmed; check Inbox.`};
 }catch(error){
  const safe=!sid&&(error instanceof StudioSmsUnavailableError||(error instanceof Error&&error.message==="Client is not opted in to SMS for this artist."));
  await db.update(studioInvoices).set({smsStatus:safe?row.smsStatus:'UNKNOWN',smsProviderId:sid,updatedAt:new Date()}).where(and(eq(studioInvoices.id,row.id),eq(studioInvoices.organizationId,row.organizationId)));
  throw Error(safe?(error as Error).message:'SMS delivery is uncertain. Check Inbox/provider status before sending again.');
 }
}
