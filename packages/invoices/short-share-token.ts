import {timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {authenticateComplianceBytes} from '@/packages/compliance/secrets';
import {invoiceAccessReference,safeInvoicePaymentUrl} from './share-token.server';
type Invoice=Parameters<typeof invoiceAccessReference>[0]&{id:string;organizationId:string};
function signature(invoice:Invoice){
 return authenticateComplianceBytes('invoice-short-share-v1',Buffer.from(`${invoice.organizationId}:${invoice.id}:${invoiceAccessReference(invoice)}`)).subarray(0,16);
}
export function shortInvoiceToken(invoice:Invoice){
 z.string().uuid().parse(invoice.id);z.string().uuid().parse(invoice.organizationId);
 if(!safeInvoicePaymentUrl(invoice.hostedUrl))throw Error('Create the invoice payment link first.');
 return Buffer.concat([Buffer.from(invoice.id.replaceAll('-',''),'hex'),signature(invoice)]).toString('base64url');
}
export function shortInvoiceId(token:string){
 if(!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
 const bytes=Buffer.from(token,'base64url');if(bytes.length!==32||bytes.toString('base64url')!==token)return null;
 const h=bytes.subarray(0,16).toString('hex');const id=`${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
 return z.string().uuid().safeParse(id).success?id:null;
}
export function validShortInvoiceToken(token:string,invoice:Invoice){
 if(shortInvoiceId(token)!==invoice.id||!safeInvoicePaymentUrl(invoice.hostedUrl))return false;
 return timingSafeEqual(Buffer.from(token,'base64url').subarray(16),signature(invoice));
}
