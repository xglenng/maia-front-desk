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
