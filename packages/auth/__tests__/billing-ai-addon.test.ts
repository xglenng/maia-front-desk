import test from 'node:test';
import assert from 'node:assert/strict';
import type Stripe from 'stripe';
import {pool} from '@/packages/db/src';
import {starterAiAddon} from '@/packages/billing/ai-addon.server';
import {billingConfiguration} from '@/packages/billing/policy';
const org='11111111-1111-4111-8111-111111111111';
const config=billingConfiguration({STRIPE_SECRET_KEY:'sk_test_fixture',NEXT_PUBLIC_APP_URL:'http://localhost',MAIA_TIERED_BILLING_STARTS_AT:'2000-01-01T00:00:00Z',MAIA_STRIPE_STARTER_PRICE_ID:'price_base',MAIA_STRIPE_AI_ADDON_PRICE_ID:'price_ai'});
const price=(id:string,amount:number)=>({id,active:true,livemode:false,currency:'usd',unit_amount:amount,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}});
test('existing Starter add-on requires review and preserves the trial without proration or duplicate subscriptions',async t=>{
 t.mock.method(pool,'connect',async()=>({query:async()=>{},release:()=>{}}) as never);
 let sub:any={id:'sub_existing',customer:'cus_own',status:'trialing',livemode:false,trial_end:Math.floor(Date.now()/1000)+86400,cancel_at_period_end:false,metadata:{maiaBillingStudio:org,maiaPlanCatalog:'tiered-2026-12',maiaPlan:'starter',maiaAiAddon:'false'},items:{data:[{id:'si_base',quantity:1,price:price('price_base',3000),current_period_end:Math.floor(Date.now()/1000)+86400}]}};
 let updates=0,last:any,key='';
 const stripe={customers:{search:async()=>({data:[{id:'cus_own',livemode:false,metadata:{maiaBillingStudio:org}}]})},subscriptions:{list:async()=>({data:[sub],has_more:false}),update:async(id:string,input:any,options:any)=>{assert.equal(id,'sub_existing');updates++;last=input;key=options.idempotencyKey;sub={...sub,metadata:input.metadata,items:{data:[...sub.items.data,{id:'si_ai',quantity:1,price:price('price_ai',5000)}]}};return sub;}},prices:{retrieve:async()=>price('price_ai',5000)}} as unknown as Stripe;
 const review=await starterAiAddon(org,stripe,undefined,config);assert.equal(review.state,'review');assert.equal(updates,0);assert.equal(review.totalMonthlyCents,8000);
 await assert.rejects(starterAiAddon(org,stripe,'f'.repeat(64),config),/changed/);assert.equal(updates,0);
 const result=await starterAiAddon(org,stripe,review.confirmation,config);assert.equal(result.state,'included');assert.equal(updates,1);assert.equal(last.proration_behavior,'none');assert.equal(last.payment_behavior,'error_if_incomplete');assert.equal(last.trial_end,undefined);assert.equal(last.billing_cycle_anchor,undefined);assert.deepEqual(last.items,[{price:'price_ai',quantity:1}]);assert.match(key,/maia-starter-ai:/);
 assert.equal((await starterAiAddon(org,stripe,review.confirmation,config)).state,'included');assert.equal(updates,1,'Repeated confirmation never adds another item');
 sub={...sub,metadata:{...sub.metadata,maiaBillingStudio:'another-org'}};await assert.rejects(starterAiAddon(org,stripe,undefined,config),/current Starter/);
 sub.metadata.maiaBillingStudio=org;sub.livemode=true;await assert.rejects(starterAiAddon(org,stripe,undefined,config),/current Starter/);
 sub.livemode=false;sub.cancel_at_period_end=true;await assert.rejects(starterAiAddon(org,stripe,undefined,config),/scheduled/);
});
test('ambiguous or foreign Stripe customers cannot enter the add-on flow',async t=>{
 t.mock.method(pool,'connect',async()=>({query:async()=>{},release:()=>{}}) as never);
 for(const data of [[],[{id:'cus_bad',livemode:false,metadata:{maiaBillingStudio:'foreign'}}],[{},{}]]){
 const stripe={customers:{search:async()=>({data})}} as unknown as Stripe;
 await assert.rejects(starterAiAddon(org,stripe,undefined,config));
 }
});
