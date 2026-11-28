import {loadConsentForm} from '@/packages/consent/server';
import {NextRequest,NextResponse} from 'next/server';
import {and,eq,sql} from 'drizzle-orm';
import {z} from 'zod';
import {identity,protectedRoute} from '@/packages/auth/server';
import {db} from '@/packages/db/src';
import {clients,conversations,messages,phoneNumbers} from '@/packages/db/src/schema';
import {authorizedInvoice} from '@/packages/invoices/access.server';
import {invoiceClient,invoiceSmsEligibility} from '@/packages/invoices/sms.server';
import {normalizePhone} from '@/packages/consent';

const headers={'Cache-Control':'private, no-store'};
async function detail(request:NextRequest){
 const id=z.string().uuid().safeParse(request.nextUrl.searchParams.get('invoiceId'));
 if(!id.success)return NextResponse.json({error:'Invalid invoice.'},{status:400,headers});
 const user=(await identity(request))!,row=await authorizedInvoice(user,id.data);
 if(!row)return NextResponse.json({error:'Invoice not found.'},{status:404,headers});
 const eligibility=await invoiceSmsEligibility(row,true);
 let delivery:string|null=null;
 if(row.smsProviderId){
  const [message]=await db.select({metadata:messages.metadata}).from(messages).innerJoin(conversations,eq(conversations.id,messages.conversationId)).where(and(eq(conversations.organizationId,row.organizationId),eq(conversations.artistId,row.artistId),eq(conversations.clientId,row.clientId!),eq(messages.externalMessageId,row.smsProviderId),sql`${messages.metadata}->>'invoiceId' = ${row.id}`)).limit(1);
  const metadata=message?.metadata as {status?:unknown}|null;
  if(typeof metadata?.status==='string')delivery=metadata.status;
 }
 const surface=await loadConsentForm(row.organizationId,row.artistId);
 const [sender]=await db.select({phone:phoneNumbers.phoneNumber}).from(phoneNumbers).where(and(eq(phoneNumbers.organizationId,row.organizationId),eq(phoneNumbers.artistId,row.artistId),eq(phoneNumbers.isPrimary,true),eq(phoneNumbers.provider,'twilio'),eq(phoneNumbers.active,true),eq(phoneNumbers.complianceStatus,'APPROVED'))).limit(1);
 const optIn=surface?.ready&&sender?{number:sender.phone,disclosure:surface.form?.disclosureText||'',publicUrl:surface.publicUrl}:null;
 return NextResponse.json({...eligibility,delivery,optIn},{headers});
}
async function savePhone(request:NextRequest){
 const input=z.object({invoiceId:z.string().uuid(),phone:z.string().min(1).max(40)}).safeParse(await request.json());
 if(!input.success)return NextResponse.json({error:'Enter a valid phone number.'},{status:400,headers});
 let phone:string;
 try{phone=normalizePhone(input.data.phone);}catch{return NextResponse.json({error:'Enter a valid US phone number or an international number beginning with +.'},{status:400,headers});}
 const user=(await identity(request))!,row=await authorizedInvoice(user,input.data.invoiceId);
 if(!row||!row.clientId||!await invoiceClient(row.organizationId,row.artistId,row.clientId,user.role==='OWNER'))return NextResponse.json({error:'Invoice client not found.'},{status:404,headers});
 const result=await db.transaction(async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`invoice-phone:${row.organizationId}`},0))`);
  const [existing]=await tx.select({id:clients.id}).from(clients).where(and(eq(clients.organizationId,row.organizationId),eq(clients.phone,phone))).limit(1);
  if(existing&&existing.id!==row.clientId)return 'duplicate';
  const [updated]=await tx.update(clients).set({phone,updatedAt:new Date()}).where(and(eq(clients.id,row.clientId!),eq(clients.organizationId,row.organizationId),sql`(${clients.phone} IS NULL OR btrim(${clients.phone}) = '')`)).returning({id:clients.id});
  return updated?'saved':'changed';
 });
 if(result!=='saved')return NextResponse.json({error:result==='duplicate'?'That phone number belongs to another client. Review the client record before sending.':'This client already has a phone number. Reload the invoice to review it.'},{status:409,headers});
 return NextResponse.json(await invoiceSmsEligibility(row),{headers});
}
export const GET=protectedRoute(detail);
export const POST=protectedRoute(savePhone);
