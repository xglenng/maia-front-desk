import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sendInvoiceChannels} from '@/packages/invoices/send-channels';
import {invoiceActionInput} from '@/packages/invoices/action-input';
test('both channels are attempted even when a channel throws synchronously',async()=>{
 let smsAttempts=0;
 const result=await sendInvoiceChannels(()=>{throw Error('Missing email address.');},async()=>{smsAttempts++;return {message:'SMS submitted.'};});
 assert.equal(smsAttempts,1);
 assert.deepEqual(result,{email:{status:'FAILED',message:'Missing email address.'},sms:{status:'SUBMITTED',message:'SMS submitted.'}});
});
test('SMS eligibility failure does not hide a successful email submission',async()=>{
 const result=await sendInvoiceChannels(async()=>({message:'Email submitted.'}),async()=>{throw Error('SMS consent required.');});
 assert.equal(result.email.status,'SUBMITTED');assert.equal(result.sms.status,'FAILED');assert.match(result.sms.message,/consent/);
});
test('send and resend require valid retry identifiers',()=>{
 const invoiceId='11111111-1111-4111-8111-111111111111';
 for(const action of ['SEND_INVOICE','RESEND_INVOICE','RESEND_SMS']){
  assert.equal(invoiceActionInput.safeParse({invoiceId,action}).success,false);
  assert.equal(invoiceActionInput.safeParse({invoiceId,action,requestId:invoiceId}).success,true);
 }
});
test('invoice permission requires an explicit attestation and a supported collection context',()=>{
 const invoiceId='11111111-1111-4111-8111-111111111111';
 for(const action of ['SEND_SMS','SEND_INVOICE','RESEND_SMS']){
  const base={invoiceId,action,requestId:invoiceId};
  assert.equal(invoiceActionInput.safeParse({...base,smsPermission:{phone:'+15555550101',method:'IN_PERSON',confirmed:true}}).success,true);
  assert.equal(invoiceActionInput.safeParse({...base,smsPermission:{phone:'+15555550101',method:'IN_PERSON',confirmed:false}}).success,false);
  assert.equal(invoiceActionInput.safeParse({...base,smsPermission:{phone:'+15555550101',method:'IMPORTED_LIST',confirmed:true}}).success,false);
 }
});

test('missing email is skipped without hiding or blocking SMS delivery',async()=>{
 const result=await sendInvoiceChannels(null,async()=>({message:'SMS submitted.'}));assert.equal(result.email.status,'SKIPPED');assert.equal(result.sms.status,'SUBMITTED');
});

test('single-action delivery accepts an expected client phone without a permission checkbox',()=>{
 const result=invoiceActionInput.safeParse({action:'SEND_INVOICE',invoiceId:'11111111-1111-4111-8111-111111111111',requestId:'11111111-1111-4111-8111-111111111111',smsRecipientPhone:'+15555550101'});assert.equal(result.success,true);if(result.success)assert.equal(result.data.smsPermission,undefined);
});
