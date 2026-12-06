import {safeSquareInvoiceUrl} from '@/packages/payments/square-finance';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {encryptComplianceBytes,decryptComplianceBytes,decryptComplianceSecret} from '@/packages/compliance/secrets';

const access=z.object({purpose:z.literal('invoice-share-v1'),organizationId:z.string().uuid(),invoiceId:z.string().uuid(),reference:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
export function invoiceReference(url:string){return createHash('sha256').update(url).digest('hex');}
export function safeInvoicePaymentUrl(raw:string|null){
 if(safeSquareInvoiceUrl(raw))return safeSquareInvoiceUrl(raw);
 try{const url=new URL(raw||'');return url.protocol==='https:'&&['invoice.stripe.com','pay.stripe.com'].includes(url.hostname)&&!url.port&&!url.username&&!url.password?url.href:null;}catch{return null;}
}
/** SMS links must belong to the invoice's processor and the configured Square environment. */
export function invoiceSmsPaymentUrl(invoice:{hostedUrl:string|null;paymentProcessor?:string;squareEnvironment?:string|null}){
 if(invoice.paymentProcessor==='SQUARE'){
  const url=safeSquareInvoiceUrl(invoice.hostedUrl);
  if(!url)return null;
  const environment=new URL(url).hostname.endsWith('squareupsandbox.com')?'sandbox':'production';
  return invoice.squareEnvironment===environment?url:null;
 }
 if(invoice.paymentProcessor&&invoice.paymentProcessor!=='STRIPE')return null;
 const url=safeInvoicePaymentUrl(invoice.hostedUrl);
 return url&&['invoice.stripe.com','pay.stripe.com'].includes(new URL(url).hostname)?url:null;
}
export function invoiceAccessReference(invoice:{hostedUrl:string|null;paymentProcessor?:string;squareEnvironment?:string|null;squareMerchantId?:string|null;squareInvoiceId?:string|null}){return invoice.paymentProcessor==='SQUARE'&&invoice.squareInvoiceId&&invoice.squareMerchantId&&invoice.squareEnvironment?invoiceReference(`square:${invoice.squareEnvironment}:${invoice.squareMerchantId}:${invoice.squareInvoiceId}`):invoiceReference(safeInvoicePaymentUrl(invoice.hostedUrl)||'');}
export function createInvoiceShareUrl(invoice:{id:string;organizationId:string;hostedUrl:string|null;paymentProcessor?:string;squareEnvironment?:string|null;squareMerchantId?:string|null;squareInvoiceId?:string|null}){
 const paymentUrl=safeInvoicePaymentUrl(invoice.hostedUrl);
 if(!paymentUrl)throw Error('Create the invoice payment link first.');
 const origin=new URL(process.env.NEXT_PUBLIC_APP_URL||'');
 if(origin.protocol!=='https:'&&!(origin.protocol==='http:'&&['localhost','127.0.0.1'].includes(origin.hostname)))throw Error('Invoice sharing requires a secure app URL.');
 const parsed=access.parse({purpose:'invoice-share-v1',organizationId:invoice.organizationId,invoiceId:invoice.id,reference:invoiceAccessReference(invoice)});
 // Fixed-width binary payload avoids putting verbose JSON in every SMS. AES-GCM
 // still authenticates the tenant, invoice and current payment URL reference.
 const payload=Buffer.concat([Buffer.from(parsed.organizationId.replaceAll('-',''),'hex'),Buffer.from(parsed.invoiceId.replaceAll('-',''),'hex'),Buffer.from(parsed.reference,'hex')]);
 const token='v2.'+encryptComplianceBytes(payload).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
 return new URL(`/pay/invoice/${token}`,origin.origin).href;
}
export function readInvoiceShareToken(token:string){
 if(token.length>1024)return null;
 try{
  if(token.startsWith('v2.')){
   const encoded=token.slice(3);
   if(!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(encoded))return null;
   const payload=decryptComplianceBytes(encoded);
   if(payload.length!==64)return null;
   const uuid=(bytes:Buffer)=>{const hex=bytes.toString('hex');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;};
   return access.parse({purpose:'invoice-share-v1',organizationId:uuid(payload.subarray(0,16)),invoiceId:uuid(payload.subarray(16,32)),reference:payload.subarray(32).toString('hex')});
  }
  // Existing links remain valid after the compact format is deployed.
  if(!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return null;
  return access.parse(JSON.parse(decryptComplianceSecret(token)));
 }catch{return null;}
}
