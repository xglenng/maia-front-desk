import {test} from 'node:test';
import assert from 'node:assert/strict';
import type Stripe from 'stripe';
import {pool} from '@/packages/db/src';
import {BILLING_PLANS,billingSelection,type PlanId} from '@/packages/billing/plans';
import {availablePlans,billingConfiguration,threeMonthTrialEnd} from '@/packages/billing/policy';
import {openSubscriptionCheckout} from '@/packages/billing/checkout.server';
const config=billingConfiguration({STRIPE_SECRET_KEY:'sk_test_synthetic',MAIA_STRIPE_STARTER_PRICE_ID:'price_starter',MAIA_STRIPE_PROFESSIONAL_PRICE_ID:'price_professional',MAIA_STRIPE_PREMIUM_PRICE_ID:'price_premium',NEXT_PUBLIC_APP_URL:'http://localhost',MAIA_THREE_MONTH_PROMO_ENABLED:'true'});
test('signup shows all published tiers and preserves the selected plan and code into billing',()=>{
 assert.deepEqual(BILLING_PLANS.map(({name,monthlyCents,smsSegments,aiReplies})=>({name,monthlyCents,smsSegments,aiReplies})),[{name:'Starter',monthlyCents:6900,smsSegments:500,aiReplies:2000},{name:'Professional',monthlyCents:12900,smsSegments:1500,aiReplies:5000},{name:'Premium',monthlyCents:24900,smsSegments:4000,aiReplies:15000}]);
 for(const plan of BILLING_PLANS){const query=new URLSearchParams({plan:plan.id,offer:'MAIA3MONTHS'});assert.deepEqual(billingSelection('?'+query),{plan:plan.id,promoCode:'MAIA3MONTHS'});}
 assert.equal(billingSelection('?plan=forged').plan,'starter');
 assert.equal(availablePlans(config).every(plan=>plan.available),true);

});
test('every tier uses its own authorized price and receives a nonstacking three-month offer',async t=>{
 t.mock.method(pool,'connect',async()=>({query:async()=>{},release:()=>{}}) as never);
 const customers=new Map<string,any>(),sessions=new Map<string,any>();const created:any[]=[];let expirations=0,priceReads=0,wrongAmount=false,expireRace=false;
 const stripe={prices:{retrieve:async(id:string)=>{priceReads++;const plan=BILLING_PLANS.find(p=>id==='price_'+p.id)!;return {active:true,livemode:false,currency:'usd',unit_amount:wrongAmount?1:plan.monthlyCents,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}};}},
 customers:{search:async(input:any)=>{const org=input.query.match(/:'([^']+)'/)[1];return {data:customers.has(org)?[customers.get(org)]:[]};},create:async(input:any)=>{const c={id:'cus_'+input.metadata.maiaBillingStudio,metadata:input.metadata};customers.set(input.metadata.maiaBillingStudio,c);return c;},retrieve:async(id:string)=>[...customers.values()].find(c=>c.id===id),update:async(id:string,input:any)=>{const c=[...customers.values()].find(c=>c.id===id);Object.assign(c.metadata,input.metadata);return c;}},subscriptions:{list:async()=>({data:[]})},
 checkout:{sessions:{list:async(input:any)=>({data:sessions.has(input.customer)?[sessions.get(input.customer)]:[],has_more:false}),expire:async(id:string)=>{if(expireRace)throw Error('Already completed');const prior=[...sessions.values()].find(s=>s.id===id);prior.status='expired';expirations++;return prior;},create:async(input:any,options:any)=>{created.push({input,options});const session={id:'cs_'+created.length,status:'open',mode:'subscription',metadata:input.metadata,url:'https://checkout.stripe.com/synthetic/'+created.length};sessions.set(input.customer,session);return session;}}}} as unknown as Stripe;
 const owner=(organization_id:string)=>({id:'owner',organization_id,role:'OWNER',name:'Owner',email:'owner@example.test'});
 for(const plan of BILLING_PLANS){
  const user=owner(plan.id);const response=await openSubscriptionCheckout(user,{plan:plan.id,promoCode:'maia3months'},stripe,config);assert.equal(response.status,200);
  const {input,options}=created.at(-1);assert.equal(input.line_items[0].price,'price_'+plan.id);assert.equal(new URL(input.cancel_url).searchParams.get('plan'),plan.id);assert.equal(new URL(input.cancel_url).searchParams.get('offer'),'MAIA3MONTHS');assert.equal(input.subscription_data.metadata.maiaPlan,plan.id);assert.equal(input.subscription_data.trial_period_days,undefined);assert.ok(Math.abs(input.subscription_data.trial_end-threeMonthTrialEnd(Date.now()/1000))<3);assert.match(options.idempotencyKey,new RegExp(':'+plan.id+':MAIA3MONTHS$'));
  const count=created.length;await openSubscriptionCheckout(user,{plan:plan.id,promoCode:'MAIA3MONTHS'},stripe,config);assert.equal(created.length,count);
 }
 // Changing tier expires the old checkout but preserves the original offer end.
 const originalEnd=created[0].input.subscription_data.trial_end;
 assert.equal((await openSubscriptionCheckout(owner('starter'),{plan:'premium',promoCode:'MAIA3MONTHS'},stripe,config)).status,200);
 assert.equal(expirations,1);assert.equal(created.at(-1).input.line_items[0].price,'price_premium');assert.equal(created.at(-1).input.subscription_data.trial_end,originalEnd);
 expireRace=true;const before=created.length;assert.equal((await openSubscriptionCheckout(owner('starter'),{plan:'professional',promoCode:'MAIA3MONTHS'},stripe,config)).status,409);assert.equal(created.length,before);expireRace=false;
 for(const plan of BILLING_PLANS){await openSubscriptionCheckout(owner('standard-'+plan.id),{plan:plan.id},stripe,config);assert.equal(created.at(-1).input.subscription_data.trial_period_days,30);assert.equal(created.at(-1).input.subscription_data.trial_end,undefined);}
 const reads=priceReads;assert.equal((await openSubscriptionCheckout(owner('forged'),{plan:'forged' as PlanId},stripe,config)).status,400);assert.equal(priceReads,reads);
 assert.equal((await openSubscriptionCheckout(owner('invalid-code'),{plan:'premium',promoCode:'invalid'},stripe,config)).status,400);assert.equal(priceReads,reads);
 wrongAmount=true;assert.equal((await openSubscriptionCheckout(owner('wrong-price'),{plan:'premium'},stripe,config)).status,503);
});
