import test from 'node:test';
import assert from 'node:assert/strict';
import {verificationRequiredForRoute} from '../email-verification-policy';
import {readFileSync} from 'node:fs';
test('trial, activation and outbound messaging require verification while setup and reads remain available',()=>{
 for(const p of ['/api/billing','/api/onboarding','/api/twilio/provision','/api/twilio/port','/api/channels','/api/invoices','/api/waiver-assignments','/api/inbox/111/messages'])assert.equal(verificationRequiredForRoute(p,'POST'),true,p);
 for(const p of ['/api/billing','/api/onboarding','/api/channels'])assert.equal(verificationRequiredForRoute(p,'GET'),false,p);
 assert.equal(verificationRequiredForRoute('/api/integrations/meta/connect','GET'),true);
 for(const p of ['/api/auth/email-verification','/api/auth/session','/api/studio','/api/services'])assert.equal(verificationRequiredForRoute(p,'POST'),false,p);
});
test('verification migration is additive and does not mark existing owners as verified',()=>{
 const sql=readFileSync('packages/db/drizzle/0046_studio_email_verification.sql','utf8');
 assert.match(sql,/FOREIGN KEY\(owner_id,organization_id\)/);assert.doesNotMatch(sql,/\b(UPDATE|INSERT|DELETE|DROP|TRUNCATE|ALTER)\b/i);
});
