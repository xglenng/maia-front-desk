import test from 'node:test';
import assert from 'node:assert/strict';
import {websiteSetupResume} from '../website-setup-policy';
test('website setup offers request forms to previously completed owners and preserves new progress',()=>{
 assert.equal(websiteSetupResume(null,'3'),2);
 assert.equal(websiteSetupResume(null,'2'),2);
 assert.equal(websiteSetupResume(null,'1'),1);
 assert.equal(websiteSetupResume('4','3'),4);
 assert.equal(websiteSetupResume('2',null),2);
 for(const bad of ['-1','5','NaN','', 'https://untrusted.example'])assert.equal(websiteSetupResume(bad,bad),0);
});

test('guided setup places website setup after services and bookable hours and resumes at payments',async()=>{
 const {availableSetupScreens}=await import('../wizard');
 const {afterWebsiteSetupHref,websiteSetupHref}=await import('../website-setup-policy');
 const {setupReturnPath}=await import('../../auth/setup-return');
 const screens=availableSetupScreens({consent:true,request:true}).map(screen=>screen.id);
 assert.ok(screens.indexOf('services')<screens.indexOf('website'));
 assert.deepEqual(screens.slice(screens.indexOf('scheduling'),screens.indexOf('payments')+1),['scheduling','website','payments']);
 assert.equal(setupReturnPath(websiteSetupHref),websiteSetupHref);
 assert.equal(setupReturnPath(afterWebsiteSetupHref),afterWebsiteSetupHref);
});
