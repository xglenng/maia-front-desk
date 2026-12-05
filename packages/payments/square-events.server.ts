import 'server-only';
import {NextResponse} from 'next/server';
import {and,eq} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {payments,studioInvoices} from '@/packages/db/src/schema';
import {processorChoiceEnabled} from './artist-settings.server';
import {syncSquareInvoice} from '@/packages/invoices/square.server';
import {reconcileSquareDepositRefund} from './square-deposits.server';
type Event={type?:string;merchant_id?:string;data?:{id?:string;object?:{invoice?:{id?:string};payment?:{id?:string;order_id?:string};refund?:{id?:string;payment_id?:string}}}};
export async function handleSquareFinancialEvent(event:Event){
 if(!processorChoiceEnabled())return null;
 const type=event.type||'',object=event.data?.object;
 let lookup;
 if(type.startsWith('invoice.')){const id=object?.invoice?.id||event.data?.id;if(id)lookup=eq(studioInvoices.squareInvoiceId,id);}
 else if(type==='payment.updated'&&object?.payment?.order_id)lookup=eq(studioInvoices.squareOrderId,object.payment.order_id);
 else if(type==='refund.updated'&&object?.refund?.payment_id)lookup=eq(studioInvoices.squarePaymentId,object.refund.payment_id);
 if(lookup){
  const [invoice]=await db.select().from(studioInvoices).where(and(eq(studioInvoices.paymentProcessor,'SQUARE'),lookup)).limit(1);
  if(invoice){if(!event.merchant_id||invoice.squareMerchantId!==event.merchant_id)return NextResponse.json({error:'Square merchant mismatch.'},{status:409});await syncSquareInvoice(invoice);return NextResponse.json({received:true});}
 }
 if(type==='refund.updated'&&object?.refund?.payment_id){
  const [p]=await db.select().from(payments).where(and(eq(payments.provider,'square'),eq(payments.providerPaymentIntentId,object.refund.payment_id))).limit(1);
  if(p){if(!event.merchant_id||p.squareMerchantId!==event.merchant_id)return NextResponse.json({error:'Square refund merchant mismatch.'},{status:409});await reconcileSquareDepositRefund(p.id);return NextResponse.json({received:true});}
 }
 return null;
}
