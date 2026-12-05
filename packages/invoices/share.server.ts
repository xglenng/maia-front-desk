import {syncSquareInvoice} from './square.server';
import {and,eq,inArray} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {organizations,studioInvoices,studioLogoAssets} from '@/packages/db/src/schema';
import {invoiceAccessReference,readInvoiceShareToken,safeInvoicePaymentUrl} from './share-token.server';

export async function publicInvoiceShare(token:string){
 const access=readInvoiceShareToken(token);
 if(!access)return null;
 let [invoice]=await db.select().from(studioInvoices).where(and(eq(studioInvoices.id,access.invoiceId),eq(studioInvoices.organizationId,access.organizationId),inArray(studioInvoices.status,['OPEN','PAID']))).limit(1);
 if(!invoice||invoiceAccessReference(invoice)!==access.reference)return null;
 if(invoice.paymentProcessor==='SQUARE'){try{invoice=(await syncSquareInvoice(invoice)).invoice;}catch{return null;}}
 if(!['OPEN','PAID'].includes(invoice.status))return null;
 const [row]=await db.select({name:organizations.name,publicName:organizations.publicName}).from(organizations).where(eq(organizations.id,invoice.organizationId)).limit(1);
 const paymentUrl=safeInvoicePaymentUrl(invoice.hostedUrl);
 if(!row||!paymentUrl)return null;
 const [logo]=await db.select({id:studioLogoAssets.id}).from(studioLogoAssets)
  .where(and(eq(studioLogoAssets.organizationId,access.organizationId),eq(studioLogoAssets.active,true))).limit(1);
 return {processor:invoice.paymentProcessor,studioName:row.publicName?.trim()||row.name,paymentUrl,logoUrl:logo?`/api/public/studio-logo/${logo.id}`:null};
}
export function htmlText(value:string){return value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
