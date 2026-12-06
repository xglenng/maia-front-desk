import {and,eq,inArray} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {studioInvoices} from '@/packages/db/src/schema';
import {shortInvoiceId,shortInvoiceToken,validShortInvoiceToken} from './short-share-token';
export function createShortInvoiceShareUrl(invoice:Parameters<typeof shortInvoiceToken>[0]){
 const origin=new URL(process.env.NEXT_PUBLIC_APP_URL||'');
 if(origin.protocol!=='https:'&&!(origin.protocol==='http:'&&['localhost','127.0.0.1'].includes(origin.hostname)))throw Error('Invoice sharing requires a secure app URL.');
 return new URL('/i/'+shortInvoiceToken(invoice),origin.origin).href;
}
export async function resolveShortInvoice(token:string){
 const id=shortInvoiceId(token);if(!id)return null;
 // The opaque ID locates a candidate only. Authenticate its tenant and payment
 // reference before disclosing anything or contacting a payment provider.
 const [row]=await db.select().from(studioInvoices).where(and(eq(studioInvoices.id,id),inArray(studioInvoices.status,['OPEN','PAID']))).limit(1);
 return row&&validShortInvoiceToken(token,row)?row:null;
}
