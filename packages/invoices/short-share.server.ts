import {invoicePublicOrigin} from './public-origin';
import {and,eq,inArray} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {studioInvoices} from '@/packages/db/src/schema';
import {shortInvoiceId,shortInvoiceToken,validShortInvoiceToken} from './short-share-token';
export function createShortInvoiceShareUrl(invoice:Parameters<typeof shortInvoiceToken>[0]){
 return new URL('/i/'+shortInvoiceToken(invoice),invoicePublicOrigin()).href;
}
export async function resolveShortInvoice(token:string){
 const id=shortInvoiceId(token);if(!id)return null;
 // The opaque ID locates a candidate only. Authenticate its tenant and payment
 // reference before disclosing anything or contacting a payment provider.
 const [row]=await db.select().from(studioInvoices).where(and(eq(studioInvoices.id,id),inArray(studioInvoices.status,['OPEN','PAID']))).limit(1);
 return row&&validShortInvoiceToken(token,row)?row:null;
}
