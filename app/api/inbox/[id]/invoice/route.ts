import {createHash} from 'node:crypto';
import {NextRequest,NextResponse} from 'next/server';
import {and,eq} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '@/packages/db/src';
import {appointments,services} from '@/packages/db/src/schema';
import {protectedRoute} from '@/packages/auth/server';
import {accessibleConversation} from '@/packages/inbox/server';
import {effectiveReplyMode} from '@/packages/inbox/draft-policy';
import {getConversationQuote} from '@/packages/inbox/quote-state.server';
import {artistInvoiceBinding} from '@/packages/payments/artist-settings.server';
import {conversationInvoiceAmount,conversationInvoiceReply} from '@/packages/invoices/conversation-policy';
import {createShortInvoiceShareUrl} from '@/packages/invoices/short-share.server';
import {POST as invoiceAction} from '@/app/api/invoices/route';
import {createDepositRequest} from '@/packages/ai/src/tools';
import {resolveAuthenticatedMaiaAgentContext} from '@/packages/ai/src/context.server';
const input=z.object({organizationId:z.string().uuid().optional(),action:z.enum(['PREVIEW','PREPARE']),serviceId:z.string().uuid(),fingerprint:z.string().optional()}).strict();
const headers={'Cache-Control':'private, no-store'};
async function post(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 const {id}=await params,access=await accessibleConversation(request,id);
 if(!access.ok)return access.error;
 const parsed=input.safeParse(await request.json());
 if(!parsed.success)return NextResponse.json({error:'Choose a service to invoice.'},{status:400,headers});
 const {conversation,artist,client}=access.row,org=access.user.organization_id;
 if(conversation.status==='CLOSED'||effectiveReplyMode(conversation.aiReplyMode,artist.aiMode,artist.requiresSupervisorApproval)!=='DRAFT')return NextResponse.json({error:'Use draft mode in an open conversation to prepare an invoice.'},{status:409,headers});
 try{
 const [service]=await db.select().from(services).where(and(eq(services.id,parsed.data.serviceId),eq(services.organizationId,org),eq(services.artistId,artist.id),eq(services.active,true))).limit(1);
 if(!service)return NextResponse.json({error:'Service not found.'},{status:404,headers});
 const binding=await artistInvoiceBinding(org,artist.id).catch(()=>{throw Error('Connect Square for this artist in payment settings before preparing an invoice.');});
 if(binding.paymentProcessor!=='SQUARE')throw Error('Connect Square for this artist before preparing a Square invoice.');
 const quote=await getConversationQuote(org,id);
 if(service.pricingType==='QUOTE'&&quote?.serviceId!==service.id)throw Error('Save an artist estimate for this service before preparing its invoice.');
 const pricing=conversationInvoiceAmount(service,quote?.serviceId===service.id?quote.priceCents:undefined);
 const [appointment]=quote?.appointmentId?await db.select().from(appointments).where(and(eq(appointments.id,quote.appointmentId),eq(appointments.organizationId,org),eq(appointments.artistId,artist.id),eq(appointments.clientId,client.id),eq(appointments.conversationId,id))).limit(1):[];
 if(pricing.depositRequired&&(!appointment||appointment.serviceId!==service.id||appointment.status!=='PAYMENT_PENDING'||appointment.depositStatus==='PAID'||appointment.depositCents!==pricing.amountCents||appointment.paymentProvider!=='SQUARE'))throw Error('Approve the client-selected date for this deposit service first. It must be awaiting the matching Square deposit; existing confirmed bookings need review.');
 const fingerprint=createHash('sha256').update(JSON.stringify({org,id,service:service.id,revision:quote?.revisionId,pricing,appointment:appointment?.id,status:appointment?.status,binding})).digest('hex');
 const preview={...pricing,serviceName:service.name,fingerprint,appointmentId:appointment?.id};
 if(parsed.data.action==='PREVIEW')return NextResponse.json(preview,{headers});
 if(parsed.data.fingerprint!==fingerprint)return NextResponse.json({error:'The service, estimate or booking changed. Review the invoice amount again.'},{status:409,headers});
 if(pricing.depositRequired){
  const {context}=await resolveAuthenticatedMaiaAgentContext(request,{organizationId:org,artistId:artist.id,clientId:client.id,conversationId:id});
  const payment=await createDepositRequest(context,appointment!.id);
  if(payment.provider!=='SQUARE'||!payment.url)throw Error('Square deposit payment link is unavailable.');
  return NextResponse.json({reply:conversationInvoiceReply(service.name,pricing.amountCents,payment.url,true),paymentUrl:payment.url,amountCents:pricing.amountCents,depositRequired:true,reusedBookingPayment:true},{headers});
 }
 // Reuse the authorized, idempotent invoice CREATE/ISSUE actions. Never call a SEND action.
 const requestId=`${fingerprint.slice(0,8)}-${fingerprint.slice(8,12)}-4${fingerprint.slice(13,16)}-a${fingerprint.slice(17,20)}-${fingerprint.slice(20,32)}`;
 const call=async(body:unknown)=>{
  const forwarded=new Headers(request.headers);forwarded.set('content-type','application/json');
  const response=await invoiceAction(new NextRequest(new URL('/api/invoices',request.url),{method:'POST',headers:forwarded,body:JSON.stringify(body)}),undefined);
  const result=await response.json();if(!response.ok)throw Error(result.error||'Square invoice could not be prepared.');return result.invoice;
 };
 const draft=await call({action:'CREATE',requestId,artistId:artist.id,clientId:client.id,clientName:`${client.firstName}${client.lastName?' '+client.lastName:''}`,clientEmail:client.email||'',dueDays:1,note:'Prepared from a Maia conversation. Share manually after review.',lines:[{name:pricing.lineName,quantity:1,unitCents:pricing.amountCents}]});
 if(draft.paymentProcessor!=='SQUARE'||draft.clientId!==client.id||draft.totalCents!==pricing.amountCents)throw Error('The saved invoice needs review before continuing.');
 const invoice=await call({action:'ISSUE',invoiceId:draft.id});
 if(invoice.status!=='OPEN'||!invoice.hostedUrl)throw Error('This invoice is no longer awaiting payment. Review it in Invoices.');
 const paymentUrl=createShortInvoiceShareUrl(invoice);
 return NextResponse.json({invoiceId:invoice.id,reply:conversationInvoiceReply(service.name,pricing.amountCents,paymentUrl,false),paymentUrl,amountCents:pricing.amountCents,depositRequired:false},{headers});
 }catch(error){return NextResponse.json({error:error instanceof Error&&!('code' in error)?error.message:'Unable to prepare the invoice. Nothing was sent.'},{status:409,headers});}
}
export const POST=protectedRoute(post);
