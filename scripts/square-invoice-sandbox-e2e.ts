/** Explicit synthetic-tenant sandbox checks; no customer delivery or real funds. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
import {POST} from '@/app/api/invoices/route';
async function main(){
 assert.equal(process.env.MAIA_STAGING_ISOLATED,'1');assert.equal(process.env.SQUARE_ENVIRONMENT,'sandbox');
 const url=new URL(process.env.DATABASE_URL!);assert.equal(url.pathname,'/maia_square_staging');assert.ok(url.hostname.startsWith('dpg-dc6aav15efls73b1oglg-a'));
 const session=JSON.parse(readFileSync('/private/tmp/maia-square-sandbox-session.json','utf8'));const org=session.organizationId;
 assert.equal((await pool.query('SELECT name FROM organizations WHERE id=$1',[org])).rows[0]?.name,'Maia Square Sandbox Test');
 const request=(body:unknown)=>new NextRequest(session.origin+'/api/invoices',{method:'POST',headers:{origin:session.origin,cookie:session.cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(process.argv[2]==='phone-only'){
  const response=await POST(request({action:'CREATE',requestId:randomUUID(),artistId:session.artistId,clientName:'Synthetic Phone Only',clientEmail:'',newClient:{phone:process.argv[3]==='preview'?'+12025550125':'+12025550124'},dueDays:1,lines:[{name:'Synthetic phone-only sandbox invoice',quantity:1,unitCents:100}]}),undefined);
  assert.equal(response.status,201);const draft=(await response.json()).invoice;
  const issued=await POST(request({action:'ISSUE',invoiceId:draft.id}),undefined);const result=await issued.json();assert.equal(issued.status,200,result.error);assert.equal(result.invoice.status,'OPEN');assert.equal(result.invoice.clientEmail,'');
  if(process.argv[3]==='preview'){
   const {createInvoiceShareUrl}=await import('@/packages/invoices/share-token.server');writeFileSync('/private/tmp/maia-square-active-invoice-preview.json',JSON.stringify({invoiceId:draft.id,shareUrl:createInvoiceShareUrl(result.invoice)}),{mode:0o600});console.log('Active synthetic invoice prepared for branded-page verification.');return;
  }
  const voided=await POST(request({action:'VOID',invoiceId:draft.id}),undefined);const cancellation=await voided.json();assert.equal(voided.status,200,cancellation.error);assert.equal(cancellation.invoice.status,'VOID');
  writeFileSync('/private/tmp/maia-square-phone-invoice-result.json',JSON.stringify({invoiceId:draft.id,paymentProcessor:'SQUARE',phoneOnly:true,issued:true,cancelled:true}),{mode:0o600});console.log('Phone-only Square sandbox invoice issued and cancelled; no customer notification sent.');
 }else if(process.argv[2]==='cancel-preview'){
  const f=JSON.parse(readFileSync('/private/tmp/maia-square-active-invoice-preview.json','utf8'));const r=await POST(request({action:'VOID',invoiceId:f.invoiceId}),undefined);assert.equal(r.status,200);console.log('Synthetic preview invoice cancelled.');
 }else if(process.argv[2]==='refund-deposit'){
  const f=JSON.parse(readFileSync('/private/tmp/maia-square-e2e-fixture.json','utf8'));assert.equal(f.organizationId,org);assert.equal(f.artistId,session.artistId);
  const {refundSquareDeposit}=await import('@/packages/payments/square-deposits.server');
  const owner=(await pool.query('SELECT user_id FROM artists WHERE id=$1 AND organization_id=$2',[session.artistId,org])).rows[0].user_id;
  const result=await refundSquareDeposit(org,f.appointmentId,f.paymentId,owner);console.log({sandboxDepositRefundStatus:result.status});
 }else if(process.argv[2]==='verify-refund'){
  const fixture=JSON.parse(readFileSync('/private/tmp/maia-square-invoice-e2e.json','utf8'));
  const result=await POST(request({action:'SYNC',invoiceId:fixture.invoiceId}),undefined);const body=await result.json();assert.equal(result.status,200,body.error);const row=body.invoice;assert.equal(row.paymentProcessor,'SQUARE');assert.equal(row.totalCents,100);assert.ok(row.providerRefundId);assert.ok(['REFUND_PENDING','REFUNDED'].includes(row.status));
  const {createInvoiceShareUrl}=await import('@/packages/invoices/share-token.server');
  writeFileSync('/private/tmp/maia-square-invoice-refund-result.json',JSON.stringify({shareUrl:createInvoiceShareUrl(row),invoiceId:row.id,squareInvoiceId:row.squareInvoiceId,squarePaymentId:row.squarePaymentId,refundId:row.providerRefundId,status:row.status,refundedCents:row.refundedCents}),{mode:0o600});console.log({squareRefundStatus:row.status,refundedCents:row.refundedCents,providerRefundRecorded:true});
 }else throw Error('Unsupported sandbox check');
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Sandbox test failed');process.exitCode=1;}).finally(()=>pool.end());
