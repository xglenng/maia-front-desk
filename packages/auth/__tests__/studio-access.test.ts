import test from 'node:test';
import assert from 'node:assert/strict';
import type Stripe from 'stripe';
import {subscriptionHasCard} from '@/packages/billing/access.server';
import {setupApi,setupPage} from '@/packages/billing/access-policy';
import {billingConfiguration} from '@/packages/billing/policy';
const config=billingConfiguration({MAIA_TIERED_BILLING_STARTS_AT:'2026-12-01T00:00:00Z',STRIPE_SECRET_KEY:'sk_test_synthetic',MAIA_STRIPE_STARTER_PRICE_ID:'price_base',NEXT_PUBLIC_APP_URL:'http://localhost'});
test('new studio access requires valid subscription scope, status, trial and a card belonging to its billing customer',async()=>{
 let status='trialing',metadataOrg='org',card:any={type:'card',customer:'cus_org',livemode:false},trialEnd=Math.floor(Date.now()/1000)+3600,hasMore=false;
 const stripe={customers:{search:async()=>({data:[{id:'cus_org',metadata:{maiaBillingStudio:'org'}}],has_more:hasMore}),retrieve:async()=>({invoice_settings:{default_payment_method:null}})},subscriptions:{list:async()=>({data:[{customer:'cus_org',status,trial_end:trialEnd,metadata:{maiaBillingStudio:metadataOrg,maiaPlanCatalog:'tiered-2026-12',maiaPlan:'starter',maiaAiAddon:'false'},items:{data:[{quantity:1,price:{id:'price_base',active:true,livemode:false,unit_amount:3000,currency:'usd',recurring:{interval:'month',interval_count:1,usage_type:'licensed'}}}]},default_payment_method:card}],has_more:false})}} as unknown as Stripe;
 assert.equal(await subscriptionHasCard(stripe,'org',config),true);
 for(const invalid of [null,{type:'card',customer:'cus_other',livemode:false},{type:'us_bank_account',customer:'cus_org',livemode:false},{type:'card',customer:'cus_org',livemode:true}]){card=invalid;assert.equal(await subscriptionHasCard(stripe,'org',config),false);}
 card={type:'card',customer:'cus_org',livemode:false};metadataOrg='other';assert.equal(await subscriptionHasCard(stripe,'org',config),false);metadataOrg='org';
 for(const invalid of ['incomplete','past_due','unpaid','canceled']){status=invalid;assert.equal(await subscriptionHasCard(stripe,'org',config),false);}status='trialing';trialEnd=1;assert.equal(await subscriptionHasCard(stripe,'org',config),false);
 hasMore=true;await assert.rejects(subscriptionHasCard(stripe,'org',config),/Ambiguous/);
});
test('only billing APIs and setup pages remain available before subscription activation',()=>{
 assert.equal(setupApi('/api/billing'),true);assert.equal(setupApi('/api/appointments'),false);assert.equal(setupApi('/api/studio/config'),false);
 assert.equal(setupPage('/settings/billing'),true);assert.equal(setupPage('/'),false);assert.equal(setupPage('/invoices'),false);
});
