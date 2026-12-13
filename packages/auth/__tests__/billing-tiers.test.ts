import {test} from 'node:test';
import assert from 'node:assert/strict';
import type Stripe from 'stripe';
import {pool} from '@/packages/db/src';
import {BILLING_PLANS,BILLING_CATALOG_VERSION,billingSelection,planFeatures,type PlanId} from '@/packages/billing/plans';
import {availablePlans,billingConfiguration} from '@/packages/billing/policy';
import {openSubscriptionCheckout} from '@/packages/billing/checkout.server';
const config=billingConfiguration({STRIPE_SECRET_KEY:'sk_test_synthetic',MAIA_STRIPE_STARTER_PRICE_ID:'price_starter',MAIA_STRIPE_PROFESSIONAL_PRICE_ID:'price_professional',MAIA_STRIPE_PREMIUM_PRICE_ID:'price_premium',MAIA_STRIPE_AI_ADDON_PRICE_ID:'price_ai',NEXT_PUBLIC_APP_URL:'http://localhost',MAIA_TIERED_BILLING_STARTS_AT:'2026-12-01T00:00:00Z'});
test('trial cards advertise the approved amounts and distinct consent and AI features',()=>{
 assert.deepEqual(BILLING_PLANS.map(p=>p.monthlyCents),[3000,6900,12900]);
 assert.deepEqual(BILLING_PLANS.map(p=>planFeatures(p.id)),[{consentForms:false,aiReplies:false},{consentForms:true,aiReplies:false},{consentForms:true,aiReplies:true}]);
 assert.equal(billingSelection('?plan=forged').plan,'starter');assert.equal(availablePlans(config).every(p=>p.available),true);
});
test('all new tiers receive exactly 30 days and an exact verified price; retries are catalog-scoped',async t=>{
 t.mock.method(pool,'connect',async()=>({query:async()=>{},release:()=>{}}) as never);
 const customers=new Map<string,any>(),sessions=new Map<string,any>();const created:any[]=[];let expirations=0,wrongAmount=false,wrongAddon=false,expireRace=false,subscribed=false,portal=0;
 const stripe={prices:{retrieve:async(id:string)=>{const plan=BILLING_PLANS.find(p=>id==='price_'+p.id);return {active:true,livemode:false,currency:'usd',unit_amount:wrongAmount?1:id==='price_ai'?(wrongAddon?1:5000):plan!.monthlyCents,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}};}},
 customers:{search:async(input:any)=>{const org=input.query.match(/:'([^']+)'/)[1];return {data:customers.has(org)?[customers.get(org)]:[]};},create:async(input:any)=>{const c={id:'cus_'+input.metadata.maiaBillingStudio,metadata:input.metadata};customers.set(input.metadata.maiaBillingStudio,c);return c;}},subscriptions:{list:async()=>({data:subscribed?[{id:'sub_legacy',status:'trialing'}]:[]})},billingPortal:{sessions:{create:async()=>{portal++;return {url:'https://billing.stripe.com/synthetic'};}}},
 checkout:{sessions:{list:async(input:any)=>({data:sessions.has(input.customer)?[sessions.get(input.customer)]:[],has_more:false}),expire:async(id:string)=>{if(expireRace)throw Error('Already completed');const prior=[...sessions.values()].find(s=>s.id===id);prior.status='expired';expirations++;return prior;},create:async(input:any,options:any)=>{created.push({input,options});const session={id:'cs_'+created.length,status:'open',mode:'subscription',metadata:input.metadata,url:'https://checkout.stripe.com/synthetic/'+created.length};sessions.set(input.customer,session);return session;}}}} as unknown as Stripe;
 const owner=(organization_id:string)=>({id:'owner',organization_id,role:'OWNER',name:'Owner',email:'owner@example.test'});
 for(const plan of BILLING_PLANS){
  assert.equal((await openSubscriptionCheckout(owner(plan.id),{plan:plan.id},stripe,config)).status,200);
  const {input,options}=created.at(-1);assert.equal(input.line_items[0].price,'price_'+plan.id);assert.equal(input.subscription_data.trial_period_days,30);assert.equal(input.subscription_data.trial_end,undefined);assert.equal(input.payment_method_collection,'always');assert.equal(input.subscription_data.metadata.maiaPlanCatalog,BILLING_CATALOG_VERSION);assert.equal(input.subscription_data.metadata.maiaPlan,plan.id);assert.match(options.idempotencyKey,/tiered-2026-12/);
  const count=created.length;await openSubscriptionCheckout(owner(plan.id),{plan:plan.id},stripe,config);assert.equal(created.length,count);
 }
 assert.equal((await openSubscriptionCheckout(owner('starter'),{plan:'premium'},stripe,config)).status,200);assert.equal(expirations,1);
 expireRace=true;assert.equal((await openSubscriptionCheckout(owner('starter'),{plan:'professional'},stripe,config)).status,409);expireRace=false;
 assert.equal((await openSubscriptionCheckout(owner('invalid-code'),{promoCode:'MAIA3MONTHS'},stripe,config)).status,400);
 assert.equal((await openSubscriptionCheckout(owner('forged'),{plan:'forged' as PlanId},stripe,config)).status,400);
 wrongAmount=true;assert.equal((await openSubscriptionCheckout(owner('wrong-price'),{plan:'premium'},stripe,config)).status,503);wrongAmount=false;
 for(const plan of ['starter','professional'] as const){
  assert.equal((await openSubscriptionCheckout(owner('ai-'+plan),{plan,aiAddon:true},stripe,config)).status,200);
  const {input}=created.at(-1);assert.deepEqual(input.line_items,[{price:'price_'+plan,quantity:1},{price:'price_ai',quantity:1}]);assert.equal(input.subscription_data.trial_period_days,30);assert.equal(input.metadata.maiaAiAddon,'true');
 }
 assert.equal((await openSubscriptionCheckout(owner('premium-ai'),{plan:'premium',aiAddon:true},stripe,config)).status,400);
 wrongAddon=true;assert.equal((await openSubscriptionCheckout(owner('bad-addon'),{plan:'starter',aiAddon:true},stripe,config)).status,503);wrongAddon=false;
 assert.equal((await openSubscriptionCheckout(owner('missing-addon'),{plan:'starter',aiAddon:true},stripe,{...config,aiAddonPriceId:undefined})).status,503);
 subscribed=true;const before=created.length;assert.equal((await openSubscriptionCheckout(owner('starter'),{},stripe,config)).status,200);assert.equal(portal,1);assert.equal(created.length,before,'Existing subscriptions are managed, never replaced');
});
