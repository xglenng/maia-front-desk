import 'server-only';
import {and,eq,or,sql} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {artists,clients,invoiceNotifications,studioInvoices,users} from '@/packages/db/src/schema';
import {invoiceFields} from './fields';
import {squarePaymentConnection,paymentClient} from '@/packages/payments/artist-settings.server';
import {assertSquarePaymentsEnabled} from '@/packages/payments/square-policy';
import {safeSquareInvoiceUrl,squareKey,type SquareInvoice,type SquareOrder} from '@/packages/payments/square-finance';
import type {InvoiceDelivery} from './delivery';
type Row=typeof studioInvoices.$inferSelect;
async function boundClient(row:Row){
 if(row.paymentProcessor!=='SQUARE'||row.squareEnvironment!==assertSquarePaymentsEnabled()||!row.squareConnectionId||!row.squareMerchantId||!row.squareLocationId)throw Error('Square invoice account needs review.');
 const c=await squarePaymentConnection(row.organizationId,row.artistId,row.squareConnectionId);
 if(c.merchantId!==row.squareMerchantId||c.environment!==row.squareEnvironment)throw Error('Square invoice merchant mismatch.');return paymentClient(c);
}
export function validateSquareInvoice(row:Row,invoice:SquareInvoice,order:SquareOrder){
 if(!invoice?.id||invoice.id!==row.squareInvoiceId||invoice.order_id!==row.squareOrderId||invoice.location_id!==row.squareLocationId||order?.id!==row.squareOrderId||order.location_id!==row.squareLocationId||order.reference_id!==row.id||order.metadata?.organizationId!==row.organizationId||order.metadata?.artistId!==row.artistId||order.total_money?.amount!==row.totalCents||order.total_money?.currency!=='USD')throw Error('Square invoice reference or total mismatch.');
 const requests=invoice.payment_requests;
 if(requests?.length!==1||requests[0].request_type!=='BALANCE'||requests[0].computed_amount_money?.amount!==row.totalCents||requests[0].computed_amount_money?.currency!=='USD')throw Error('Square invoice payment schedule needs review.');
}
async function saved(id:string,org:string){return (await db.select(invoiceFields).from(studioInvoices).where(and(eq(studioInvoices.id,id),eq(studioInvoices.organizationId,org))).limit(1))[0];}
async function save(row:Row,values:Partial<typeof studioInvoices.$inferInsert>){await db.update(studioInvoices).set({...values,updatedAt:new Date()}).where(and(eq(studioInvoices.id,row.id),eq(studioInvoices.organizationId,row.organizationId)));return saved(row.id,row.organizationId);}
export async function issueSquareInvoice(initial:Row,email?:string){
 let row=initial;const client=await boundClient(row);
 const [recipient]=row.clientId?await db.select({phone:clients.phone}).from(clients).where(and(eq(clients.id,row.clientId),eq(clients.organizationId,row.organizationId))).limit(1):[];
 const contactEmail=row.clientEmail||email||'';
 if(!contactEmail&&!recipient?.phone)throw Error('Add a client mobile number or email before issuing a Square invoice.');
 if(!row.clientEmail&&contactEmail)row=await save(row,{clientEmail:contactEmail});
 if(row.status==='ISSUING'&&!row.squareInvoiceId&&Date.now()-(row.issuingAt||row.updatedAt).getTime()>23*3600000)throw Error('This invoice needs support review before retrying.');
 if(!['DRAFT','ISSUING','OPEN'].includes(row.status))return row;
 if(row.status==='DRAFT')row=await save(row,{status:'ISSUING',issuingAt:new Date(),clientEmail:row.clientEmail||email||''});
 if(!row.issuingAt)row=await save(row,{issuingAt:new Date()});
 if(!row.squareCustomerId){
  const r=await client.call<{customer:{id:string}}>('/v2/customers',{idempotency_key:squareKey('invoice-customer',row.id),given_name:row.clientName,...(row.clientEmail?{email_address:row.clientEmail}:{})});
  if(!r.customer?.id)throw Error('Square customer is unavailable.');row=await save(row,{squareCustomerId:r.customer.id});
 }
 // SHARE_MANUALLY prevents Square from sending notifications, but publishing still requires a payer contact.
 await client.call(`/v2/customers/${encodeURIComponent(row.squareCustomerId!)}`,{...(row.clientEmail?{email_address:row.clientEmail}:{}),...(recipient?.phone?{phone_number:recipient.phone}:{})},'PUT');
 if(!row.squareOrderId){
  const r=await client.call<{order:SquareOrder}>('/v2/orders',{idempotency_key:squareKey('invoice-order',row.id),order:{location_id:row.squareLocationId,reference_id:row.id,customer_id:row.squareCustomerId,metadata:{organizationId:row.organizationId,artistId:row.artistId,maiaInvoiceId:row.id},line_items:(row.lines as Array<{name:string;quantity:number;unitCents:number}>).map(l=>({name:l.name,quantity:String(l.quantity),base_price_money:{amount:l.unitCents,currency:'USD'}}))}});
  if(!r.order?.id||r.order.total_money?.amount!==row.totalCents||r.order.total_money.currency!=='USD')throw Error('Square invoice order total mismatch.');row=await save(row,{squareOrderId:r.order.id});
 }
 if(!row.squareInvoiceId){
  const due=new Date(row.issuingAt!.getTime()+row.dueDays*86400000).toISOString().slice(0,10);
  const r=await client.call<{invoice:SquareInvoice}>('/v2/invoices',{idempotency_key:squareKey('invoice-create',row.id),invoice:{location_id:row.squareLocationId,order_id:row.squareOrderId,primary_recipient:{customer_id:row.squareCustomerId},delivery_method:'SHARE_MANUALLY',payment_requests:[{request_type:'BALANCE',due_date:due,tipping_enabled:false,automatic_payment_source:'NONE'}],accepted_payment_methods:{card:true,square_gift_card:false,bank_account:false,buy_now_pay_later:false,cash_app_pay:false},title:'Invoice',description:row.note||undefined}});
  if(!r.invoice?.id)throw Error('Square invoice is unavailable.');row=await save(row,{squareInvoiceId:r.invoice.id});
 }
 let invoice=await client.getInvoice(row.squareInvoiceId!);const order=await client.getOrder(row.squareOrderId!);validateSquareInvoice(row,invoice,order);
 if(invoice.status==='DRAFT'){
  // Square snapshots recipient contact when an invoice is created; refresh that snapshot after customer edits.
  const cleared=await client.call<{invoice:SquareInvoice}>(`/v2/invoices/${encodeURIComponent(invoice.id)}`,{invoice:{version:invoice.version},fields_to_clear:['primary_recipient']},'PUT');
  invoice=cleared.invoice;
  const updated=await client.call<{invoice:SquareInvoice}>(`/v2/invoices/${encodeURIComponent(invoice.id)}`,{invoice:{version:invoice.version,primary_recipient:{customer_id:row.squareCustomerId}}},'PUT');
  invoice=updated.invoice;validateSquareInvoice(row,invoice,order);
  const r=await client.call<{invoice:SquareInvoice}>(`/v2/invoices/${encodeURIComponent(invoice.id)}/publish`,{version:invoice.version,idempotency_key:squareKey('invoice-publish',row.id+':'+invoice.version)});invoice=r.invoice;validateSquareInvoice(row,invoice,order);
 }
 if(!invoice.public_url){invoice=await client.getInvoice(row.squareInvoiceId!);validateSquareInvoice(row,invoice,order);}
 const url=safeSquareInvoiceUrl(invoice.public_url);if(!url)throw Error('Square invoice link is not ready. Retry this invoice.');
 await save(row,{hostedUrl:url});return (await syncSquareInvoice(await saved(row.id,row.organizationId))).invoice;
}
export async function syncSquareInvoice(initial:Row){
 const client=await boundClient(initial);if(!initial.squareInvoiceId||!initial.squareOrderId)throw Error('Create the invoice link first.');
 const invoice=await client.getInvoice(initial.squareInvoiceId),order=await client.getOrder(initial.squareOrderId);validateSquareInvoice(initial,invoice,order);
 let payment:Awaited<ReturnType<typeof client.retrievePayment>>|null=null;
 const completed=invoice.payment_requests?.[0]?.total_completed_amount_money;
 if(['PAID','REFUNDED','PARTIALLY_REFUNDED'].includes(invoice.status)||completed&&completed.amount>0){
  if(!completed||completed.amount!==initial.totalCents||completed.currency!=='USD'||order.tenders?.length!==1)throw Error('Square invoice payment needs review.');
  const id=order.tenders[0].payment_id||order.tenders[0].id;
  payment=await client.retrievePayment(id);
  if(payment.id!==id||payment.order_id!==initial.squareOrderId||payment.location_id!==initial.squareLocationId||payment.status!=='COMPLETED'||payment.amount_money?.amount!==initial.totalCents||payment.amount_money.currency!=='USD'||(initial.squarePaymentId&&payment.id!==initial.squarePaymentId))throw Error('Square invoice payment mismatch.');
 }
 let refundStatus:string|undefined;
 if(initial.providerRefundId&&payment){const r=await client.getRefund(initial.providerRefundId);if(r.id!==initial.providerRefundId||r.payment_id!==payment.id||r.amount_money.amount!==initial.totalCents||r.amount_money.currency!=='USD'||(r.location_id&&r.location_id!==initial.squareLocationId))throw Error('Square refund reference mismatch.');refundStatus=r.status;if(!['PENDING','COMPLETED','FAILED','REJECTED'].includes(refundStatus))throw Error('Square refund status needs review.');}
 const url=safeSquareInvoiceUrl(invoice.public_url);
 const row=await db.transaction(async tx=>{
  await tx.execute(sql`SELECT id FROM studio_invoices WHERE id=${initial.id} AND organization_id=${initial.organizationId} FOR UPDATE`);
  const [current]=await tx.select().from(studioInvoices).where(and(eq(studioInvoices.id,initial.id),eq(studioInvoices.organizationId,initial.organizationId)));
  if(!current||current.squareInvoiceId!==invoice.id||current.squareConnectionId!==initial.squareConnectionId)throw Error('Invoice changed during verification.');
  let status=current.status,refunded=current.refundedCents;
  if(payment){
   if(payment.refunded_money&&payment.refunded_money.currency!=='USD')throw Error('Square refund currency mismatch.');
   refunded=Number(payment.refunded_money?.amount||0);if(!Number.isSafeInteger(refunded)||refunded<current.refundedCents||refunded>current.totalCents)throw Error('Square refund total needs review.');
   if(refundStatus==='PENDING'){status='REFUND_PENDING';refunded=current.refundedCents;}
   else if(refundStatus==='FAILED'||refundStatus==='REJECTED')status='REFUND_REVIEW';
   else if(refunded===current.totalCents)status='REFUNDED';else if(refunded>0)status='REFUND_REVIEW';else if(!['REFUND_PENDING','REFUND_REVIEW','REFUNDED'].includes(current.status))status='PAID';
  }else if(!['PAID','REFUND_PENDING','REFUND_REVIEW','REFUNDED'].includes(current.status)){
   if(invoice.status==='CANCELED')status='VOID';else if(['UNPAID','PARTIALLY_PAID','PAYMENT_PENDING'].includes(invoice.status))status='OPEN';else if(invoice.status==='DRAFT')status='ISSUING';else throw Error('Square invoice status needs review.');
  }
  if(current.status==='REFUNDED'){status='REFUNDED';refunded=current.refundedCents;}
  const [updated]=await tx.update(studioInvoices).set({status,hostedUrl:status==='VOID'?null:url||current.hostedUrl,squarePaymentId:payment?.id||current.squarePaymentId,refundedCents:refunded,updatedAt:new Date()}).where(and(eq(studioInvoices.id,current.id),eq(studioInvoices.organizationId,current.organizationId))).returning(invoiceFields);
  if(status==='PAID'){
   const [a]=await tx.select({userId:artists.userId}).from(artists).where(and(eq(artists.id,current.artistId),eq(artists.organizationId,current.organizationId)));
   const recipients=await tx.select({id:users.id}).from(users).where(and(eq(users.organizationId,current.organizationId),or(eq(users.role,'OWNER'),a?.userId?and(eq(users.role,'ARTIST'),eq(users.id,a.userId)):undefined)));
   if(recipients.length)await tx.insert(invoiceNotifications).values(recipients.map(u=>({organizationId:current.organizationId,invoiceId:current.id,userId:u.id}))).onConflictDoNothing();
  }return updated;
 });
 const due=invoice.payment_requests?.[0]?.due_date;
 const delivery:InvoiceDelivery={processor:'SQUARE',paymentUrl:row.hostedUrl||'',pdfUrl:null,amountRemaining:row.status==='OPEN'?row.totalCents:0,dueAt:due?Date.parse(due+'T23:59:59Z')/1000:null,finalizedAt:row.issuingAt?row.issuingAt.getTime()/1000:null,invoiceNumber:invoice.invoice_number||null};
 return {invoice:row,delivery,remote:invoice};
}
export async function cancelSquareInvoice(row:Row){
 const current=await syncSquareInvoice(row);if(current.invoice.status!=='OPEN')throw Error('Only open invoices can be cancelled.');
 const client=await boundClient(row);
 try{await client.call(`/v2/invoices/${encodeURIComponent(row.squareInvoiceId!)}/cancel`,{version:current.remote.version});}catch{const check=await syncSquareInvoice(row);if(check.invoice.status==='VOID')return check.invoice;if(check.invoice.status==='PAID')throw Error('This invoice was paid and cannot be cancelled.');throw Error('Square cancellation is uncertain. Refresh and retry this invoice.');}
 return (await syncSquareInvoice(row)).invoice;
}
export async function refundSquareInvoice(row:Row,userId:string){
 const [owner]=await db.select({id:users.id}).from(users).where(and(eq(users.id,userId),eq(users.organizationId,row.organizationId),eq(users.role,'OWNER')));if(!owner)throw Error('Owner access required.');
 const client=await boundClient(row);row=(await syncSquareInvoice(row)).invoice;
 if(row.status==='REFUNDED')return row;
 if(row.status==='REFUND_PENDING'&&row.providerRefundId)return row;
 if(!['PAID','REFUND_PENDING'].includes(row.status)||!row.squarePaymentId||row.refundedCents!==0)throw Error('This invoice needs review before refunding.');
 row=await save(row,{status:'REFUND_PENDING',refundRequestedByUserId:row.refundRequestedByUserId||userId,refundRequestedAt:row.refundRequestedAt||new Date()});
 const result=await client.call<{refund:{id:string;status:string;payment_id:string;amount_money:{amount:number;currency:string}}}>('/v2/refunds',{idempotency_key:squareKey('invoice-full-refund',row.id),payment_id:row.squarePaymentId,amount_money:{amount:row.totalCents,currency:'USD'},reason:'Studio invoice refund'});
 const r=result.refund;if(!r?.id||r.payment_id!==row.squarePaymentId||r.amount_money.amount!==row.totalCents||r.amount_money.currency!=='USD')throw Error('Square refund reference mismatch.');
 await save(row,{providerRefundId:r.id,...(['FAILED','REJECTED'].includes(r.status)?{status:'REFUND_REVIEW'}:{})});
 return (await syncSquareInvoice(await saved(row.id,row.organizationId))).invoice;
}
