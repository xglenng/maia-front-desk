import test from 'node:test';
import assert from 'node:assert/strict';
import type Stripe from 'stripe';
import {pool} from '@/packages/db/src';
import {billingConfiguration} from '@/packages/billing/policy';
import {openSubscriptionCheckout} from '@/packages/billing/checkout.server';
import {setupReturnPath} from '../setup-return';
const user={id:'owner',organization_id:'org',name:'Owner',email:'owner@example.test',role:'OWNER'};
const config=billingConfiguration({STRIPE_SECRET_KEY:'sk_test_synthetic',MAIA_BILLING_PUBLISHABLE_KEY:'pk_test_synthetic',MAIA_TIERED_BILLING_STARTS_AT:'2026-12-01T00:00:00Z',MAIA_STRIPE_STARTER_PRICE_ID:'price_starter',MAIA_STRIPE_PROFESSIONAL_PRICE_ID:'price_professional',MAIA_STRIPE_AI_ADDON_PRICE_ID:'price_ai',NEXT_PUBLIC_APP_URL:'http://localhost'});
test('embedded checkout is scoped, resumable, card-required and does not replace existing subscriptions',async t=>{
 t.mock.method(pool,'connect',async()=>({query:async()=>{},release:()=>{}}) as never);
 let session:any=null,created=0,expired=0,portal=0,subscribed=false,foreign=false,failExpire=false,retrieves=0;
 const inputs:any[]=[],keys:string[]=[];
 const stripe={prices:{retrieve:async(id:string)=>({active:true,livemode:false,currency:'usd',unit_amount:id==='price_ai'?5000:id==='price_professional'?6900:3000,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}})},customers:{search:async()=>({data:[{id:'cus_org',metadata:{maiaBillingStudio:'org'}}]})},subscriptions:{list:async()=>({data:subscribed?[{id:'sub_existing'}]:[]})},billingPortal:{sessions:{create:async()=>{portal++;return {url:'https://billing.stripe.com/existing'};}}},checkout:{sessions:{list:async()=>({data:session?[{...session,client_secret:null}]:[],has_more:false}),retrieve:async()=>{retrieves++;return {...session,customer:foreign?'cus_other':session.customer};},expire:async()=>{if(failExpire)throw Error('Synthetic checkout race');expired++;session.status='expired';return session;},create:async(input:any,options:any)=>{created++;inputs.push(input);keys.push(options.idempotencyKey);session={id:'cs_'+created,mode:'subscription',status:'open',ui_mode:input.ui_mode,customer:input.customer,metadata:input.metadata,client_secret:'cs_synthetic_secret_'+created,url:input.ui_mode==='embedded'?null:'https://checkout.stripe.com/hosted'};return session;}}}} as unknown as Stripe;
 const first=await openSubscriptionCheckout(user,{plan:'professional',aiAddon:true,embedded:true},stripe,config);assert.equal(first.status,200);assert.match(first.headers.get('cache-control')!,/no-store/);const body=await first.json();assert.equal(body.publishableKey,'pk_test_synthetic');assert.equal(body.clientSecret,'cs_synthetic_secret_1');assert.equal(body.url,undefined);
 assert.equal(inputs[0].ui_mode,'embedded');assert.equal(inputs[0].redirect_on_completion,'never');assert.equal(inputs[0].success_url,undefined);assert.equal(inputs[0].cancel_url,undefined);assert.deepEqual(inputs[0].payment_method_types,['card']);assert.equal(inputs[0].payment_method_collection,'always');assert.equal(inputs[0].subscription_data.trial_period_days,30);assert.deepEqual(inputs[0].line_items,[{price:'price_professional',quantity:1},{price:'price_ai',quantity:1}]);assert.match(keys[0],/:embedded$/);
 assert.equal((await openSubscriptionCheckout(user,{plan:'professional',aiAddon:true,embedded:true},stripe,config)).status,200);assert.equal(created,1);assert.equal(retrieves,1);
 foreign=true;await assert.rejects(openSubscriptionCheckout(user,{plan:'professional',aiAddon:true,embedded:true},stripe,config),/unavailable/);foreign=false;
 assert.equal((await openSubscriptionCheckout(user,{plan:'starter',embedded:true},stripe,config)).status,200);assert.equal(expired,1);assert.equal(created,2);
 failExpire=true;assert.equal((await openSubscriptionCheckout(user,{plan:'professional',embedded:true},stripe,config)).status,409);assert.equal(created,2);failExpire=false;
 // Old hosted sessions must expire before switching to an embedded form.
 session.ui_mode='hosted';session.url='https://checkout.stripe.com/old';assert.equal((await openSubscriptionCheckout(user,{plan:'starter',embedded:true},stripe,config)).status,200);assert.equal(expired,2);
 const before=created;subscribed=true;const existing=await openSubscriptionCheckout(user,{plan:'starter',embedded:true},stripe,config);assert.equal((await existing.json()).url,'https://billing.stripe.com/existing');assert.equal(portal,1);assert.equal(created,before);
 const unavailable=await openSubscriptionCheckout(user,{embedded:true},stripe,{...config,embeddedAvailable:false});assert.equal(unavailable.status,503);assert.equal(created,before);
});
test('embedded key mode and sign-in return path are validated',()=>{
 assert.equal(config.embeddedAvailable,true);
 assert.equal(billingConfiguration({STRIPE_SECRET_KEY:'sk_live_synthetic',MAIA_BILLING_PUBLISHABLE_KEY:'pk_test_synthetic'}).embeddedAvailable,false);
 assert.equal(setupReturnPath('/settings/billing/card?plan=professional&ai=1'),'/settings/billing/card?plan=professional&ai=1');
 assert.equal(setupReturnPath('/settings/billing/card?plan=starter&next=https://evil.example'),'/settings/billing/card?plan=starter');
 assert.equal(setupReturnPath('https://evil.example/settings/billing/card?plan=premium'),'/');
});
