import test from 'node:test';
import assert from 'node:assert/strict';
import type Stripe from 'stripe';
import {BILLING_CATALOG_VERSION,monthlyTotal} from '@/packages/billing/plans';
import {verifiedPlanFeatures,LEGACY_FEATURES,NO_PREMIUM_FEATURES} from '@/packages/billing/features-policy';
import {resolveStudioFeatures} from '@/packages/billing/features.server';
import {paidConsentMutation,paidAiMutation} from '@/packages/billing/route-features';
import {billingConfiguration} from '@/packages/billing/policy';
const org='11111111-1111-4111-8111-111111111111';
const prices={starter:'price_starter',professional:'price_professional',premium:'price_premium'};
const now=Date.parse('2035-01-01T00:00Z');
function subscription(plan:'starter'|'professional'|'premium',addon=false){
 const price=(id:string,amount:number)=>({quantity:1,price:{id,active:true,livemode:false,currency:'usd',unit_amount:amount,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}}});
 return {status:'trialing',created:1,trial_end:now/1000+30*86400,metadata:{maiaBillingStudio:org,maiaPlanCatalog:BILLING_CATALOG_VERSION,maiaPlan:plan,maiaAiAddon:String(addon)},items:{data:[price(prices[plan],{starter:3000,professional:6900,premium:12900}[plan]),...(addon?[price('price_ai',5000)]:[])]}};
}
const resolve=(s:ReturnType<typeof subscription>)=>verifiedPlanFeatures(s,org,prices,true,now,'price_ai');
test('feature tiers and optional AI match actual verified recurring subscription items',()=>{
 for(const [plan,addon,consent,ai,total] of [['starter',false,false,false,3000],['starter',true,false,true,8000],['professional',false,true,false,6900],['professional',true,true,true,11900],['premium',false,true,true,12900]] as const){
  assert.deepEqual(resolve(subscription(plan,addon)),{consentForms:consent,aiReplies:ai,planId:plan,legacy:false});assert.equal(monthlyTotal(plan,addon),total);
 }
 assert.deepEqual(resolve(subscription('premium',true)),NO_PREMIUM_FEATURES,'Never double-charge included AI');
 const bad=subscription('starter',true);bad.items.data[1].price.unit_amount=1;assert.deepEqual(resolve(bad),NO_PREMIUM_FEATURES);
 for(const status of ['past_due','canceled','unpaid','paused','incomplete']){const s=subscription('premium');s.status=status;assert.deepEqual(resolve(s),NO_PREMIUM_FEATURES);}
 const expired=subscription('premium');expired.trial_end=now/1000-1;assert.deepEqual(resolve(expired),NO_PREMIUM_FEATURES);
 const foreign=subscription('premium');foreign.metadata.maiaBillingStudio='other';assert.deepEqual(resolve(foreign),NO_PREMIUM_FEATURES);
 const wrongMode=subscription('premium');wrongMode.items.data[0].price.livemode=true;assert.deepEqual(resolve(wrongMode),NO_PREMIUM_FEATURES);
 const extra=subscription('premium');extra.items.data.push(extra.items.data[0]);assert.deepEqual(resolve(extra),NO_PREMIUM_FEATURES);
});
test('existing studios and legacy subscriptions are retained; new subscriptions cannot spoof a tier',async()=>{
 const config=billingConfiguration({STRIPE_SECRET_KEY:'sk_test_synthetic',NEXT_PUBLIC_APP_URL:'http://localhost',MAIA_TIERED_BILLING_STARTS_AT:'2030-01-01T00:00:00Z',MAIA_STRIPE_STARTER_PRICE_ID:prices.starter,MAIA_STRIPE_PROFESSIONAL_PRICE_ID:prices.professional,MAIA_STRIPE_PREMIUM_PRICE_ID:prices.premium,MAIA_STRIPE_AI_ADDON_PRICE_ID:'price_ai'});
 let customer:any;let subs:any[]=[];
 const stripe={customers:{search:async()=>({data:customer?[customer]:[],has_more:false})},subscriptions:{list:async()=>({data:subs,has_more:false})}} as unknown as Stripe;
 const old=new Date('2026-01-01'),fresh=new Date('2035-01-01');
 assert.deepEqual(await resolveStudioFeatures(stripe,org,old,config),LEGACY_FEATURES);
 assert.deepEqual(await resolveStudioFeatures(stripe,org,fresh,config),NO_PREMIUM_FEATURES);
 customer={id:'cus_own',metadata:{maiaBillingStudio:'foreign'}};await assert.rejects(resolveStudioFeatures(stripe,org,fresh,config),/scope mismatch/);
 customer.metadata.maiaBillingStudio=org;subs=[subscription('starter',true)];subs[0].status='active';
 assert.deepEqual((await resolveStudioFeatures(stripe,org,fresh,config)).aiReplies,true);
 delete subs[0].metadata.maiaPlanCatalog;assert.deepEqual(await resolveStudioFeatures(stripe,org,old,config),LEGACY_FEATURES);assert.deepEqual(await resolveStudioFeatures(stripe,org,fresh,config),NO_PREMIUM_FEATURES);
 subs=[subscription('premium'),subscription('professional')];await assert.rejects(resolveStudioFeatures(stripe,org,fresh,config),/Multiple current/);
});
test('paid consent never blocks SMS opt-in, existing client signatures or history reads',()=>{
 for(const p of ['/api/consent-forms','/api/compliance/status','/api/public/waivers/native','/api/waiver-submissions'])assert.equal(paidConsentMutation(p,'POST'),false);
 assert.equal(paidConsentMutation('/api/waiver-integrations','POST'),true);assert.equal(paidConsentMutation('/api/waivers','POST'),true);
 assert.equal(paidConsentMutation('/api/waiver-integrations/id/native/publish','POST'),true);assert.equal(paidConsentMutation('/api/waiver-integrations','GET'),false);assert.equal(paidConsentMutation('/api/waiver-integrations/id','DELETE'),false);
 assert.equal(paidAiMutation('/api/ai/settings','PUT'),true);assert.equal(paidAiMutation('/api/ai/settings','GET'),false);
});

test('plan summary includes both recurring amounts for the AI add-on',async t=>{
 const {studioPlan}=await import('@/packages/billing/plan-summary.server');
 const keys=['MAIA_STRIPE_STARTER_PRICE_ID','MAIA_STRIPE_AI_ADDON_PRICE_ID'];const old={...process.env};
 Object.assign(process.env,{MAIA_STRIPE_STARTER_PRICE_ID:'price_starter',MAIA_STRIPE_AI_ADDON_PRICE_ID:'price_ai'});t.after(()=>{for(const key of keys){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}});
 const sub=subscription('starter',true);sub.status='active';
 const stripe={customers:{search:async()=>({data:[{id:'cus_own',metadata:{maiaBillingStudio:org}}]})},subscriptions:{list:async()=>({data:[sub],has_more:false})}} as unknown as Stripe;
 const summary=await studioPlan(stripe,org);assert.equal(summary.amountCents,8000);assert.equal(summary.name,'Starter + AI');
 sub.items.data.push(sub.items.data[1]);await assert.rejects(studioPlan(stripe,org),/Plan needs review/);
});
