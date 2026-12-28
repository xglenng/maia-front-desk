import test from 'node:test';
import assert from 'node:assert/strict';
import {emailOrigin} from '../email-origin';
import {setupAccountMatches,setupAccountPath,verificationLinkState} from '../setup-account';
import {guidedSetupWelcomePath,verifiedStudioDestination} from '@/packages/onboarding/welcome';
import {setupReturnPath} from '../setup-return';
const owner='11111111-1111-4111-8111-111111111111';
test('email links prefer the canonical Maia origin over the old service origin',()=>{
 assert.equal(emailOrigin({MAIA_BILLING_APP_URL:'https://app.maia.gavakatasoftware.com/path',NEXT_PUBLIC_APP_URL:'https://old.onrender.com'}).origin,'https://app.maia.gavakatasoftware.com');
 for(const value of ['http://unsafe.example','https://user:password@example.com','invalid'])assert.throws(()=>emailOrigin({MAIA_BILLING_APP_URL:value}));
});
test('setup links compare the signed-in owner without selecting another account',()=>{
 assert.equal(setupAccountMatches(owner,{id:owner,role:'OWNER'}),true);
 assert.equal(setupAccountMatches(owner,{id:'22222222-2222-4222-8222-222222222222',role:'OWNER'}),false);
 assert.equal(setupAccountMatches(owner,{id:owner,role:'ARTIST'}),false);
 assert.equal(setupAccountMatches('',{id:'',role:'OWNER'}),false);
 assert.equal(setupReturnPath(setupAccountPath(owner)),setupAccountPath(owner));
 assert.equal(setupReturnPath(setupAccountPath(owner)+'&plan=professional&ai=1'),setupAccountPath(owner)+'&plan=professional&ai=1');
 assert.equal(setupReturnPath('/setup-account?owner=//evil.example'),'/');
 assert.equal(setupReturnPath(setupAccountPath(owner)+'&next=https://evil.example'),setupAccountPath(owner));
});

test('a missing email-link token takes the recovery path instead of normal signup',()=>{
 assert.equal(verificationLinkState(owner,''),'incomplete-email-link');
 assert.equal(verificationLinkState(null,''),'signup');
 assert.equal(verificationLinkState(owner,'synthetic-token'),'confirmation');
 assert.equal(verificationLinkState(null,'synthetic-token'),'confirmation');
});

test('verified studio owners reach the dashboard invitation while other destinations are preserved',()=>{
 assert.equal(verifiedStudioDestination({required:true,role:'OWNER',next:'/'}),guidedSetupWelcomePath);
 assert.equal(verifiedStudioDestination({required:true,role:'OWNER',next:'/settings/billing/card'}),'/settings/billing/card');
 assert.equal(verifiedStudioDestination({required:true,role:'ARTIST',next:'/'}),'/');
 assert.equal(verifiedStudioDestination({required:false,role:'OWNER',next:'/'}),'/');
 assert.equal(setupReturnPath(guidedSetupWelcomePath),guidedSetupWelcomePath);
 assert.equal(setupReturnPath(guidedSetupWelcomePath+'&next=//evil.example'),'/');
});
