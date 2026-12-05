import 'server-only';
import {and,eq} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {artistPaymentSettings,squarePaymentConnections} from '@/packages/db/src/schema';
import {artistInvoiceBinding,processorChoiceEnabled,stripeInvoicesReady} from '@/packages/payments/artist-settings.server';
export async function invoicePaymentsReady(organizationId:string,artistId?:string){
 if(artistId){try{await artistInvoiceBinding(organizationId,artistId);return true;}catch{return false;}}
 if(await stripeInvoicesReady(organizationId))return true;
 if(!processorChoiceEnabled())return false;
 const rows=await db.select({id:artistPaymentSettings.artistId}).from(artistPaymentSettings).innerJoin(squarePaymentConnections,and(eq(squarePaymentConnections.id,artistPaymentSettings.squareConnectionId),eq(squarePaymentConnections.organizationId,artistPaymentSettings.organizationId),eq(squarePaymentConnections.artistId,artistPaymentSettings.artistId))).where(and(eq(artistPaymentSettings.organizationId,organizationId),eq(artistPaymentSettings.processor,'SQUARE'),eq(squarePaymentConnections.status,'CONNECTED'),eq(squarePaymentConnections.environment,'sandbox')));
 return rows.length>0;
}
