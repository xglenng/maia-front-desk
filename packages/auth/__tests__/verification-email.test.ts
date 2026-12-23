import test from 'node:test';
import assert from 'node:assert/strict';
import {verificationEmail} from '../verification-email';
test('branded verification email preserves the account/token URL in HTML and plain text',()=>{
 const url='https://app.maia.gavakatasoftware.com/verify-email?owner=synthetic&plan=starter&ai=1#token='+'a'.repeat(64);
 const email=verificationEmail(url);
 assert.match(email.html,/alt="Maia logo"/);
 assert.ok(email.html.includes('https://app.maia.gavakatasoftware.com/brand/v2/icon-180.png'));
 assert.equal(email.html.split('href="'+url.replaceAll('&','&amp;')+'"').length-1,2);
 assert.ok(email.text.includes(url));assert.match(email.html,/30 days free/);assert.match(email.text,/No card required/);
 assert.match(email.html,/30 minutes/);assert.match(email.html,/same email address/);
 assert.doesNotMatch(email.html,/<script|<form|data:image/i);
});
test('verification template escapes HTML and rejects unsafe destinations',()=>{
 const email=verificationEmail('https://maia.example/verify-email?hint=%22%3E%3Cscript%3E&plan=starter#token=synthetic');
 assert.match(email.html,/&amp;plan=starter/);assert.doesNotMatch(email.html,/<script>/);
 for(const url of ['javascript:alert(1)','http://maia.example/verify-email','https://user:pass@maia.example/verify-email','https://maia.example/other'])assert.throws(()=>verificationEmail(url));
});

import {studioAccessMessage} from '@/packages/billing/access-policy';
test('older setup gates do not falsely report an expired trial',()=>{
 assert.doesNotMatch(studioAccessMessage('checkout_required'),/trial has ended/i);
 assert.match(studioAccessMessage('trial_expired'),/trial has ended/i);
 assert.match(studioAccessMessage('verify_email'),/Verify/);
});
