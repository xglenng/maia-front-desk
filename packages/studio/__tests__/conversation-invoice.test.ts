import test from 'node:test';
import assert from 'node:assert/strict';
import {conversationInvoiceAmount,conversationInvoiceReply} from '@/packages/invoices/conversation-policy';
const service={name:'Tattoo',basePriceCents:20000,depositType:'NONE',depositAmountCents:null,depositPercent:null};
test('conversation invoice uses configured price, approved quote and validated deposits',()=>{
 assert.equal(conversationInvoiceAmount(service).amountCents,20000);
 assert.equal(conversationInvoiceAmount(service,25000).amountCents,25000);
 assert.equal(conversationInvoiceAmount({...service,depositType:'FIXED',depositAmountCents:5000}).amountCents,5000);
 assert.equal(conversationInvoiceAmount({...service,depositType:'PERCENT',depositPercent:25},24000).amountCents,6000);
 for(const value of [{...service,basePriceCents:null},{...service,depositType:'FIXED'},{...service,depositType:'FIXED',depositAmountCents:30000},{...service,depositType:'PERCENT',depositPercent:101}]) assert.throws(()=>conversationInvoiceAmount(value));
});
test('invoice reply never claims a deposit booking is confirmed',()=>{
 const reply=conversationInvoiceReply('Tattoo',5000,'https://example.test/pay',true);
 assert.match(reply,/\$50.00 deposit is required to confirm/);
 assert.doesNotMatch(reply,/Appointment confirmed|See you/);
});
