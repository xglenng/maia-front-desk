import {test} from 'node:test';
import assert from 'node:assert/strict';
import type Stripe from 'stripe';
import {pool} from '@/packages/db/src';
import {openSubscriptionCheckout} from '@/packages/billing/checkout.server';
import {billingConfiguration} from '@/packages/billing/policy';
const user={id:'owner',organization_id:'studio-a',role:'OWNER',name:'Owner',email:'owner@example.test'};
const config=billingConfiguration({MAIA_TIERED_BILLING_STARTS_AT:'2026-12-01T00:00:00Z',STRIPE_SECRET_KEY:'sk_test_synthetic',MAIA_STRIPE_PRICE_ID:'price_synthetic',NEXT_PUBLIC_APP_URL:'http://localhost',MAIA_THREE_MONTH_PROMO_ENABLED:'true'});
test('checkout sends studio-scoped trials to the platform account and preserves retry safety',async t=>{
 let releaseCount=0,portal=0;const locks:string[]=[];const customers=new Map<string,any>();const sessions=new Map<string,any>();const created:any[]=[];
 let currentOrg='',subscription=false,wrongMode=false,fail=false;
 t.mock.method(pool,'connect',async()=>({query:async(_sql:string,params:string[])=>{locks.push(params[0]);},release:()=>{releaseCount++;}}) as never);
 const stripe={prices:{retrieve:async()=>({active:true,livemode:wrongMode,currency:'usd',unit_amount:3000,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}})},
 customers:{retrieve:async(id:string)=>[...customers.values()].find(c=>c.id===id),update:async(id:string,input:any)=>{const c=[...customers.values()].find(c=>c.id===id);Object.assign(c.metadata,input.metadata);return c;},search:async(input:any)=>{currentOrg=input.query.match(/:'([^']+)'/)[1];return {data:customers.has(currentOrg)?[customers.get(currentOrg)]:[]};},create:async(input:any,options:any)=>{assert.equal(options.idempotencyKey,'maia-trial:'+currentOrg);const customer={id:'cus_'+currentOrg,created:Math.floor(Date.now()/1000),...input};customers.set(currentOrg,customer);return customer;}},
 subscriptions:{list:async(input:any)=>{assert.equal(input.customer,'cus_'+currentOrg);return {data:subscription?[{id:'sub_existing'}]:[]};}},
 billingPortal:{sessions:{create:async()=>{portal++;return {url:'https://billing.stripe.com/synthetic'};}}},
 checkout:{sessions:{list:async(input:any)=>({data:sessions.has(input.customer)?[sessions.get(input.customer)]:[],has_more:false}),create:async(input:any,options:any)=>{if(fail)throw Error('Synthetic Stripe failure');created.push({input,options});const session={id:'cs_'+created.length,status:'open',url:'https://checkout.stripe.com/synthetic/'+created.length,mode:'subscription',metadata:input.metadata};sessions.set(input.customer,session);return session;}}}} as unknown as Stripe;
 const first=await openSubscriptionCheckout(user,{},stripe,config);assert.equal(first.status,200);
 assert.deepEqual(created[0].input.payment_method_types,['card']);
 assert.equal(created.length,1);assert.equal(created[0].input.customer,'cus_studio-a');assert.equal(created[0].input.metadata.maiaBillingStudio,'studio-a');assert.equal(created[0].input.metadata.maiaOffer,'');assert.equal(created[0].input.payment_method_collection,'always');assert.equal(created[0].input.subscription_data.trial_period_days,30);assert.equal(created[0].input.subscription_data.trial_end,undefined);assert.equal(created[0].input.subscription_data.trial_settings.end_behavior.missing_payment_method,'cancel');assert.equal(created[0].input.subscription_data.transfer_data,undefined);
 assert.equal((await openSubscriptionCheckout(user,{},stripe,config)).status,200);assert.equal(created.length,1);
 assert.equal((await openSubscriptionCheckout(user,{},stripe,config)).status,200);assert.equal(created.length,1);
 assert.equal((await openSubscriptionCheckout({...user,organization_id:'studio-b'},{},stripe,config)).status,200);assert.equal(created[1].input.customer,'cus_studio-b');assert.equal(created[1].input.subscription_data.trial_period_days,30);
 subscription=true;assert.equal((await openSubscriptionCheckout(user,{},stripe,config)).status,200);assert.equal(portal,1);assert.equal(created.length,2);subscription=false;
 wrongMode=true;assert.equal((await openSubscriptionCheckout(user,{},stripe,config)).status,503);wrongMode=false;
 fail=true;await assert.rejects(openSubscriptionCheckout({...user,organization_id:'studio-c'},{},stripe,config),/Synthetic/);
 assert.equal(locks.filter(key=>key==='maia-trial:studio-a').length,8);assert.equal(releaseCount,6);
});
