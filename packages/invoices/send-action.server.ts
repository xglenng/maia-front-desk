import type {studioInvoices} from '@/packages/db/src/schema';
import {normalizePhone} from '@/packages/consent';
import type {InvoiceDelivery} from './delivery';
import {invoiceSmsEligibility,sendInvoiceSms} from './sms.server';
import {recordInvoiceSmsPermission} from './sms-permission.server';
/** The authenticated Send Invoice action records invoice-only transaction permission. */
export async function sendInvoiceSmsFromAction(row:typeof studioInvoices.$inferSelect,userId:string,delivery:InvoiceDelivery,resendRequestId?:string,options?:{expectedPhone?:string;permission?:Parameters<typeof recordInvoiceSmsPermission>[2]}){
 const eligibility=await invoiceSmsEligibility(row,true);
 if(options?.expectedPhone&&normalizePhone(options.expectedPhone)!==eligibility.phone)throw Error('The client phone changed. Refresh the invoice before sending.');
 if(!eligibility.consent&&eligibility.phone)await recordInvoiceSmsPermission(row,userId,options?.permission??{phone:eligibility.phone,method:'SEND_ACTION',confirmed:true});
 return sendInvoiceSms(row,undefined,delivery,resendRequestId);
}
