import {test} from 'node:test';
import assert from 'node:assert/strict';
import {billingConfiguration,requestedTrial,threeMonthTrialEnd} from '@/packages/billing/policy';
const env={MAIA_TIERED_BILLING_STARTS_AT:'2026-12-01T00:00:00Z',STRIPE_SECRET_KEY:'sk_live_synthetic',MAIA_STRIPE_PRICE_ID:'price_synthetic',NEXT_PUBLIC_APP_URL:'https://maia.example'};
test('live subscription billing requires explicit enablement, a price and a secure origin',()=>{
 assert.equal(billingConfiguration(env).enabled,false);
 assert.equal(billingConfiguration({...env,MAIA_BILLING_APP_URL:'https://app.maia.example'}).origin,'https://app.maia.example');
 assert.equal(billingConfiguration({...env,MAIA_BILLING_ENABLED:'true'}).enabled,true);
 for(const origin of ['http://maia.example','https://user:pass@maia.example','invalid'])assert.equal(billingConfiguration({...env,MAIA_BILLING_ENABLED:'true',NEXT_PUBLIC_APP_URL:origin}).enabled,false);
 assert.equal(billingConfiguration({...env,MAIA_BILLING_ENABLED:'true',MAIA_STRIPE_PRICE_ID:''}).enabled,false);
 assert.equal(billingConfiguration({...env,STRIPE_SECRET_KEY:'sk_test_synthetic',NEXT_PUBLIC_APP_URL:'http://localhost:3000'}).enabled,true);
 assert.equal(billingConfiguration({...env,STRIPE_SECRET_KEY:'sk_live_synthetic',MAIA_STRIPE_PRICE_ID:'',MAIA_STRIPE_TRIAL_TEST_PRICE_ID:'price_test',MAIA_BILLING_ENABLED:'true'}).enabled,false);
});
test('three calendar months clamp month-end dates and preserve UTC time',()=>{
 for(const [start,end] of [['2026-11-28T17:15:00Z','2027-02-28T17:15:00Z'],['2026-01-31T17:15:00Z','2026-04-30T17:15:00Z'],['2023-11-30T17:15:00Z','2024-02-29T17:15:00Z']])assert.equal(new Date(threeMonthTrialEnd(Date.parse(start)/1000)*1000).toISOString(),new Date(end).toISOString());
});
test('new subscriptions always use 30 days and retired offers cannot change it',()=>{
 const created=Date.parse('2026-11-28T17:15:00Z')/1000;
 assert.deepEqual(requestedTrial('',true,created),{trial_period_days:30});
 assert.throws(()=>requestedTrial(' maia3months ',true,created),/30-day/);
 assert.throws(()=>requestedTrial('MAIA3MONTHS',false,created),/unavailable/);
 assert.throws(()=>requestedTrial('made-up',true,created),/unavailable/);
});
