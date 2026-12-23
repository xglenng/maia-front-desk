import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localCheckoutTerms,trialGrant,grantFeatures} from '@/packages/billing/trial-policy';
import {readOnlyStudioApi,readOnlyStudioPage,setupApi} from '@/packages/billing/access-policy';
const now=Date.parse('2026-12-23T12:00:00Z');
test('local trial ends exactly once, respects exact expiry, and keeps Starter AI separate from consent',()=>{
 const trial={planId:'starter' as const,aiAddon:true,startedAt:new Date(now-29*86400000).toISOString(),expiresAt:new Date(now+86400000).toISOString(),checkoutStartedAt:null};
 assert.deepEqual(grantFeatures(trialGrant(trial,now)!),{planId:'starter',legacy:false,aiReplies:true,consentForms:false});
 assert.equal(trialGrant(trial,Date.parse(trial.expiresAt)),null);assert.equal(trialGrant({...trial,startedAt:null},now),null);
 assert.equal(trialGrant({...trial,startedAt:new Date(now+1).toISOString()},now),null);
});
test('card setup never restarts or shortens a local trial and never prorates the final 48 hours',()=>{
 assert.deepEqual(localCheckoutTerms(new Date(now+20*86400000).toISOString(),now),{trial_end:now/1000+20*86400});
 assert.deepEqual(localCheckoutTerms(new Date(now+86400000).toISOString(),now),{billing_cycle_anchor:now/1000+86400,proration_behavior:'none'});
 assert.deepEqual(localCheckoutTerms(new Date(now).toISOString(),now),{});
});
test('expired trial reads are narrowly allowed; all writes, OAuth, AI and billing changes remain protected',()=>{
 for(const p of ['/api/appointments','/api/clients','/api/inbox/id','/api/invoices/id']){assert.equal(readOnlyStudioApi(p,'GET'),true);assert.equal(readOnlyStudioApi(p,'POST'),false);}
 for(const p of ['/api/integrations/meta/connect','/api/ai/chat','/api/payments/connect'])assert.equal(readOnlyStudioApi(p,'GET'),false);
 assert.equal(readOnlyStudioPage('/inbox'),true);assert.equal(readOnlyStudioPage('/settings/ai'),false);assert.equal(setupApi('/api/billing/pilot'),true);
});
