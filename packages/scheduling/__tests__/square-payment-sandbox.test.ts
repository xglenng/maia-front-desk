import test from 'node:test';
import assert from 'node:assert/strict';
import {NextRequest} from 'next/server';
import {SquareApiClient} from '../square/client';
import {POST as paymentWebhook} from '@/app/api/payments/square/webhook/route';
import {pool} from '@/packages/db/src';

test('payment link uses sandbox endpoint, integer USD amount and stable idempotency key',async t=>{
 const prior=process.env.SQUARE_ENVIRONMENT;process.env.SQUARE_ENVIRONMENT='sandbox';
 t.after(()=>{if(prior===undefined)delete process.env.SQUARE_ENVIRONMENT;else process.env.SQUARE_ENVIRONMENT=prior;});
 let calls=0;
 const client=new SquareApiClient('synthetic-sandbox-token',async(input,options)=>{
  calls++;assert.equal(String(input),'https://connect.squareupsandbox.com/v2/online-checkout/payment-links');
  assert.equal(options?.method,'POST');const body=JSON.parse(String(options?.body));
  assert.equal(body.idempotency_key,'synthetic-deposit-key');assert.equal(body.quick_pay.location_id,'synthetic-location');
  assert.deepEqual(body.quick_pay.price_money,{amount:3000,currency:'USD'});
  return new Response(JSON.stringify({payment_link:{id:'synthetic-link',order_id:'synthetic-order',url:'https://sandbox.square.link/u/synthetic'}}));
 });
 const input={idempotencyKey:'synthetic-deposit-key',locationId:'synthetic-location',amountCents:3000,description:'Synthetic service deposit',appointmentId:'synthetic-appointment'};
 assert.equal((await client.createPaymentLink(input)).orderId,'synthetic-order');
 for(const amountCents of [0,-1,0.5,Number.MAX_SAFE_INTEGER+1])await assert.rejects(client.createPaymentLink({...input,amountCents}),/positive integer/);
 assert.equal(calls,1);
});

test('Square webhook rejects unsigned and incorrectly signed requests before database access',async t=>{
 const previous=process.env.SQUARE_WEBHOOK_SIGNATURE_KEY;process.env.SQUARE_WEBHOOK_SIGNATURE_KEY='synthetic-signature-key';
 t.after(()=>{if(previous===undefined)delete process.env.SQUARE_WEBHOOK_SIGNATURE_KEY;else process.env.SQUARE_WEBHOOK_SIGNATURE_KEY=previous;});
 t.mock.method(pool,'query',async()=>{throw Error('Untrusted webhook must not read the database');});
 assert.equal((await paymentWebhook(new NextRequest('http://localhost/api/payments/square/webhook',{method:'POST',body:'{}'}))).status,400);
 const response=await paymentWebhook(new NextRequest('http://localhost/api/payments/square/webhook',{method:'POST',headers:{'x-square-hmacsha256-signature':'incorrect'},body:'{}'}));
 assert.equal(response.status,400);
});
