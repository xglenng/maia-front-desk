import { z } from 'zod';
import {INVOICE_SMS_PERMISSION_METHODS} from './sms-permission';

export const invoiceEmail = z.string().trim().email('Enter a valid customer email address.').max(254);
const optionalActionEmail = z.preprocess(value => typeof value === 'string' && !value.trim() ? undefined : value, invoiceEmail.optional());
export const invoiceActionInput = z.object({
 action:z.enum(['ISSUE','SYNC','SEND_SMS','SEND_EMAIL','VOID','MARK_PAID','RESEND_EMAIL','SEND_INVOICE','RESEND_INVOICE','RESEND_SMS','REFUND']),
 invoiceId:z.string().uuid(),
 requestId:z.string().uuid().optional(),
 customerEmail:optionalActionEmail,
 recipientEmail:optionalActionEmail,
 smsRecipientPhone:z.string().min(1).max(40).optional(),
 smsPermission:z.object({phone:z.string().min(1).max(40),method:z.enum(INVOICE_SMS_PERMISSION_METHODS),confirmed:z.literal(true)}).optional(),
}).refine(value=>!['RESEND_EMAIL','SEND_INVOICE','RESEND_INVOICE','RESEND_SMS'].includes(value.action)||Boolean(value.requestId),'A resend request is required.');
