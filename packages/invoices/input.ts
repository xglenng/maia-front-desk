import {clientBirthDate} from '@/packages/studio/client-input';
import {z} from 'zod';
import {calendarClientSchema} from '@/packages/studio/calendar-client-schema';
export const invoiceInput=z.object({artistId:z.string().uuid(),requestId:z.string().uuid(),clientId:z.string().uuid().optional(),newClient:z.object({phone:calendarClientSchema.shape.phone,dateOfBirth:clientBirthDate.optional()}).optional(),clientName:z.string().trim().min(1).max(160),clientEmail:z.union([z.string().trim().email().max(254),z.literal('')]).default(''),dueDays:z.number().int().min(1).max(90).default(1),note:z.string().trim().max(1000).default(''),lines:z.array(z.object({name:z.string().trim().min(1).max(160),quantity:z.number().int().min(1).max(99),unitCents:z.number().int().min(1).max(100_000_000)})).min(1).max(40)}).refine(value=>!value.clientId||!value.newClient,'Choose an existing customer or add a new customer.').refine(value=>value.lines.reduce((total,line)=>total+line.quantity*line.unitCents,0)<=100_000_000,'Invoice total exceeds the limit.');

/** Payment terms in the studio's local timezone; this does not expire the link. */
export function invoiceDeadlineText(dueAt?:number|null,timeZone='UTC'){
 if(!dueAt||!Number.isFinite(dueAt)||!Number.isFinite(new Date(dueAt*1000).getTime()))return '';
 let format:Intl.DateTimeFormat;
 try{format=new Intl.DateTimeFormat('en-US',{timeZone,month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});}
 catch{format=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});}
 return ` Payment due by ${format.format(new Date(dueAt*1000))}.`;
}
