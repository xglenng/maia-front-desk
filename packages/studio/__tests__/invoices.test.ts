import {test} from 'node:test';
import assert from 'node:assert/strict';
import {invoiceInput,invoiceDeadlineText} from '../../invoices/input';
import {InvoiceIssueError,invoiceErrorDetails} from '../../invoices/issue.server';
import {invoiceDeliveryLabel,invoiceStatusLabel} from '../../invoices/status';
const base={artistId:'11111111-1111-4111-8111-111111111111',requestId:'22222222-2222-4222-8222-222222222222',clientName:'Test Client',clientEmail:'client@example.test',lines:[{name:'Tattoo',quantity:1,unitCents:1000}]};
test('invoice input validates client, amounts, limits, and due dates',()=>{
 assert.equal(invoiceInput.safeParse(base).success,true);
 assert.equal(invoiceInput.parse(base).dueDays,1);
 assert.equal(invoiceInput.parse({...base,dueDays:7}).dueDays,7);
 for(const change of [{clientEmail:'bad'},{dueDays:0},{dueDays:91},{lines:[]},{lines:[{name:'x',quantity:2,unitCents:100000000}]},{lines:[{name:'x',quantity:1,unitCents:-1}]}])assert.equal(invoiceInput.safeParse({...base,...change}).success,false);
});

test('invoice messages use the provider deadline without inventing expiration',()=>{
 assert.equal(invoiceDeadlineText(null),'');
 assert.equal(invoiceDeadlineText(NaN),'');
 assert.equal(invoiceDeadlineText(1793721600,'America/Denver'),' Payment due by Nov 3, 2026, 9:00 AM MST.');
 assert.equal(invoiceDeadlineText(1793721600,'bad-zone'),invoiceDeadlineText(1793721600));
 assert.equal(invoiceDeadlineText(1793721600),' Payment due by Nov 3, 2026, 4:00 PM UTC.');
});

test('new invoice customers validate and normalize optional phone numbers',()=>{
 assert.equal(invoiceInput.parse({...base,newClient:{phone:'(435) 555-1212'}}).newClient?.phone,'+14355551212');
 assert.equal(invoiceInput.parse({...base,newClient:{}}).newClient?.phone,undefined);
 assert.equal(invoiceInput.safeParse({...base,newClient:{phone:'123'}}).success,false);
 assert.equal(invoiceInput.safeParse({...base,clientId:base.artistId,newClient:{}}).success,false);
});

test('invoice failure logging excludes provider messages and unsafe fields',()=>{
 const details=invoiceErrorDetails(new InvoiceIssueError('Retry','invoice_create',{type:'StripeInvalidRequestError',code:'account_invalid',param:'customer@example.test',statusCode:400,message:'private customer data'}));
 assert.deepEqual(details,{stage:'invoice_create',type:'StripeInvalidRequestError',code:'account_invalid',param:undefined,statusCode:400});
});

test('invoice status labels prioritize payment and preserve delivery outcomes',()=>{
 assert.equal(invoiceStatusLabel('DRAFT','NOT_SENT'),'Draft');
 assert.equal(invoiceStatusLabel('OPEN','NOT_SENT'),'Link ready');
 assert.equal(invoiceStatusLabel('OPEN','SENT'),'Sent');
 assert.equal(invoiceStatusLabel('PAID','SENT'),'Paid');
 assert.equal(invoiceStatusLabel('REFUND_PENDING','SENT'),'Refund pending');
 assert.equal(invoiceStatusLabel('REFUNDED','SENT'),'Refunded');
 assert.equal(invoiceStatusLabel('REFUND_REVIEW','SENT'),'Refund needs review');
 assert.equal(invoiceStatusLabel('VOID','SENT'),'Cancelled');
 assert.equal(invoiceDeliveryLabel('SENT','delivered'),'Delivered');
 assert.match(invoiceDeliveryLabel('SENT','queued'),/Submitted to provider/);
 assert.match(invoiceDeliveryLabel('SENT','undelivered'),/failed/);
 assert.match(invoiceDeliveryLabel('UNKNOWN',null),/uncertain/);
});

test('invoice actions normalize empty email fields without obscuring retry validation', async () => {
 const {invoiceActionInput}=await import('../../invoices/action-input');
 const action={action:'ISSUE',invoiceId:base.requestId};
 for(const email of [undefined,'','   '])assert.equal(invoiceActionInput.parse({...action,customerEmail:email}).customerEmail,undefined);
 assert.equal(invoiceActionInput.parse({...action,customerEmail:' client@example.test '}).customerEmail,'client@example.test');
 assert.equal(invoiceActionInput.safeParse({...action,customerEmail:'not-an-email'}).success,false);
 assert.equal(invoiceActionInput.safeParse({...action,invoiceId:'invalid'}).success,false);
 assert.equal(invoiceActionInput.safeParse({...action,action:'CHARGE'}).success,false);
 assert.equal(invoiceActionInput.safeParse({...action,customerEmail:123}).success,false);
});
