import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('onboarding uses the owner-only shared texting confirmation and its existing queue', () => {
  const wizard = readFileSync('app/onboarding/readiness-panel.tsx', 'utf8');
  const editor = readFileSync('components/sms/toll-free-registration.tsx', 'utf8');
  const route = readFileSync('app/api/twilio/toll-free/route.ts', 'utf8');
  const queue = readFileSync('packages/compliance/studio-sms-setup.server.ts', 'utf8');

  assert.match(wizard, /screen\.id === 'sms' && user\?\.role === 'OWNER'[\s\S]*?<MessagingRegistration key=\{user\.organization_id\} managed inOnboarding/);
  assert.match(editor, /if\(managed&&!setupChecked\)return/);
  assert.match(editor, /if\s*\(managed\s*&&\s*setup\s*&&\s*!reviewingAssigned\)/);
  assert.match(editor, /send\(managed \? 'QUEUE_SHARED' : 'SUBMIT', event\)/);
  assert.match(route, /confirmed:z\.literal\(true\)/);
  assert.match(queue, /ON CONFLICT \(organization_id\) DO NOTHING/);
});

test('policy review links back to the onboarding confirmation', () => {
  const editor = readFileSync('components/sms/toll-free-registration.tsx', 'utf8');
  const policies = readFileSync('app/compliance/page.tsx', 'utf8');

  assert.match(editor, /inOnboarding\?"\/compliance\?from=onboarding-sms"/);
  assert.match(policies, /href="\/onboarding\?step=messaging&amp;item=sms"/);
});

test('signup texting reviews tenant policies before publishing and reserving a number', () => {
  const editor = readFileSync('components/sms/toll-free-registration.tsx', 'utf8');
  assert.match(editor, /if \(autoVolume && !draft\?\.hostedVerificationAvailable\)/);
  assert.match(editor, /ref=\{capturePolicyInput\}/);
  assert.match(editor, /generatePrivacyPolicy\(policyPreview\)/);
  assert.match(editor, /generateTerms\(policyPreview\)/);
  assert.match(editor, /!policiesConfirmed\s*\|\|\s*form\.get\('reserveConfirmed'\)!=='on'/);
  assert.match(editor, /Request number and submit verification/);
  assert.match(editor, /await complianceJson\('\/api\/compliance\/publish',[\s\S]*?action:'RESERVE_NUMBER'/);
});

test('signup requires automatic verification and omits the duplicate setup checklist', () => {
  const editor = readFileSync('components/sms/toll-free-registration.tsx', 'utf8');
  assert.match(editor, /name="BusinessContactPhone" defaultValue=\{draft.fields.BusinessContactPhone\} required/);
  assert.match(editor, /name="autoSubmitVolume" required/);
  assert.match(editor, /volumeChoice.value : fromWelcome \? '100'/);
  assert.doesNotMatch(editor, /Assign the number only/);
  assert.match(editor, /!fromWelcome && setupStatus === 'NUMBER_ASSIGNED'[\s\S]*?studio-texting-missing/);
  assert.match(editor, /!fromWelcome && setupStatus === 'NUMBER_ASSIGNED' && draft && !draft.optInFormUrl/);
});
