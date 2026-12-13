import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {Pool} from 'pg';
import type Stripe from 'stripe';
import {pool} from '@/packages/db/src';
import {openSubscriptionCheckout} from '@/packages/billing/checkout.server';
import {billingConfiguration} from '@/packages/billing/policy';
const container=process.env.MAIA_BILLING_TEST_CONTAINER;
test('real PostgreSQL studio lock serializes subscription checkout and reuses the first offer',{skip:!container},async t=>{
 assert.match(container!,/^[a-f0-9]{64}$/);
 assert.equal(execFileSync('docker',['inspect','--format','{{index .Config.Labels "maia-purpose"}}',container!],{encoding:'utf8'}).trim(),'billing-integration');
 const mapping=execFileSync('docker',['port',container!,'5432/tcp'],{encoding:'utf8'}).trim();assert.match(mapping,/^127\.0\.0\.1:\d+$/);
 const local=new Pool({host:'127.0.0.1',port:Number(mapping.split(':')[1]),user:'postgres',password:'synthetic-local-only',database:'maia_billing_test'});
 try{
 t.mock.method(pool,'connect',local.connect.bind(local));
 const customers=new Map<string,any>();let calls=0;const sessions=new Map<string,any>();
 const stripe={prices:{retrieve:async(id:string)=>({active:true,livemode:false,currency:'usd',unit_amount:id==='price_professional'?6900:id==='price_premium'?12900:3000,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}})},customers:{retrieve:async(id:string)=>[...customers.values()].find(c=>c.id===id),update:async(id:string,input:any)=>{const c=[...customers.values()].find(c=>c.id===id);Object.assign(c.metadata,input.metadata);return c;},search:async(input:any)=>{const org=input.query.match(/:'([^']+)'/)[1];return {data:customers.has(org)?[customers.get(org)]:[]};},create:async(input:any)=>{const org=input.metadata.maiaBillingStudio;const customer={id:'cus_'+org,created:Math.floor(Date.now()/1000),metadata:input.metadata};customers.set(org,customer);return customer;}},subscriptions:{list:async()=>({data:[]})},checkout:{sessions:{list:async(input:any)=>({data:sessions.has(input.customer)?[sessions.get(input.customer)]:[],has_more:false}),create:async(input:any)=>{calls++;const session={id:'cs_'+calls,status:'open',mode:'subscription',customer:input.customer,ui_mode:input.ui_mode,client_secret:input.ui_mode==='embedded'?'synthetic_client_secret':null,metadata:input.metadata,url:'https://checkout.stripe.com/synthetic/'+calls};sessions.set(input.customer,session);return session;}}}} as unknown as Stripe;
 const config=billingConfiguration({MAIA_TIERED_BILLING_STARTS_AT:'2026-12-01T00:00:00Z',STRIPE_SECRET_KEY:'sk_test_synthetic',MAIA_STRIPE_PRICE_ID:'price_synthetic',MAIA_STRIPE_PROFESSIONAL_PRICE_ID:'price_professional',MAIA_STRIPE_PREMIUM_PRICE_ID:'price_premium',NEXT_PUBLIC_APP_URL:'http://localhost',MAIA_THREE_MONTH_PROMO_ENABLED:'true'});
 const user={id:'owner',organization_id:'synthetic-studio',role:'OWNER',name:'Owner',email:'owner@example.test'};
 const result=await Promise.all(Array.from({length:4},()=>openSubscriptionCheckout(user,{},stripe,config)));
 assert.ok(result.every(response=>response.status===200));assert.equal(calls,1);assert.equal(customers.size,1);
 const urls=await Promise.all(result.map(async response=>(await response.json()).url));assert.equal(new Set(urls).size,1);
 assert.equal((await openSubscriptionCheckout({...user,organization_id:'other-studio'}, {},stripe,config)).status,200);assert.equal(calls,2);assert.equal(customers.size,2);
 for(const plan of ['professional','premium'] as const){const count:number=calls;const responses=await Promise.all(Array.from({length:4},()=>openSubscriptionCheckout({...user,organization_id:plan+'-studio'},{plan},stripe,config)));assert.ok(responses.every(response=>response.status===200));assert.equal(calls,count+1);}
 const embeddedConfig={...config,publishableKey:'pk_test_synthetic',embeddedAvailable:true};
 const before=calls;const embedded=await Promise.all(Array.from({length:4},()=>openSubscriptionCheckout({...user,organization_id:'embedded-studio'},{embedded:true},stripe,embeddedConfig)));
 assert.ok(embedded.every(response=>response.status===200));assert.equal(calls,before+1);
 const secrets=await Promise.all(embedded.map(async response=>(await response.json()).clientSecret));assert.equal(new Set(secrets).size,1);assert.equal(secrets[0],'synthetic_client_secret');
 }finally{await local.end();}
});
