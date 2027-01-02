import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingTollFreeNumber, resolveSmsStep, type SmsStepFacts } from '../sms-step';

const account = { id: 'account', accountSid: 'AC' + 'a'.repeat(32), status: 'ACTIVE' };
const base: SmsStepFacts = {
  legalSetup: { customers: [{ id: 'c', legalName: 'Studio', customerType: 'STUDIO' }], accounts: [account], bindings: [{ legalCustomerId: 'c', accountId: 'account' }], artists: [], intents: [], liveCreationEnabled: false },
  phones: [{ provisioned: true }],
  registration: { status: 'NOT_STARTED', readiness: { ready: true }, consentFormsReady: true },
};
const withRegistration = (registration: Partial<NonNullable<SmsStepFacts['registration']>>): SmsStepFacts => ({ ...base, registration: { ...base.registration!, ...registration } });

test('chooses the first incomplete SMS setup step', () => {
  assert.equal(resolveSmsStep({ ...base, legalSetup: { ...base.legalSetup, bindings: [] } }), 'business');
  assert.equal(resolveSmsStep({ ...base, registration: null }), 'business');
  assert.equal(resolveSmsStep({ ...base, phones: [{ provisioned: false }] }), 'phone');
  assert.equal(resolveSmsStep({ ...base, phones: [] }), 'phone');
});

test('registration states open Campaign registration', () => {
  for (const status of ['NOT_STARTED', 'CUSTOMER_PROFILE_PENDING', 'A2P_PROFILE_PENDING', 'BRAND_PENDING', 'CAMPAIGN_PENDING', 'CUSTOMER_PROFILE_REJECTED', 'CAMPAIGN_REJECTED', 'SUBMISSION_ERROR']) {
    assert.equal(resolveSmsStep(withRegistration({ status, consentFormsReady: false })), 'campaign', status);
  }
});

test('opens consent only when approved registration lacks consent, or registration cannot start without it', () => {
  assert.equal(resolveSmsStep(withRegistration({ status: 'APPROVED', consentFormsReady: false })), 'consent');
  assert.equal(resolveSmsStep(withRegistration({ status: 'NOT_STARTED', readiness: { ready: false }, consentFormsReady: false })), 'consent');
  assert.equal(resolveSmsStep(withRegistration({ status: 'APPROVED' })), 'campaign');
});

test('toll-free senders route to verification without requiring an A2P profile',()=>{
 assert.equal(resolveSmsStep({...base,registration:null,phones:[{provisioned:true,phoneNumber:{phoneNumber:'+18885550123',complianceStatus:'TOLL_FREE_NOT_SUBMITTED'}}]}),'campaign');
});

const pending = {phoneNumber: {provider:'twilio', phoneNumber:'+18885550123', complianceStatus:'TOLL_FREE_PENDING', active:false}};

test('assigned toll-free number under review replaces setup even before activation', () => {
  assert.equal(pendingTollFreeNumber([pending]), '+18885550123');
  assert.equal(pendingTollFreeNumber([{phoneNumber:null}, pending, pending]), '+18885550123');
});

test('review summary never hides a different line, a correction or an unsubmitted registration', () => {
  assert.equal(pendingTollFreeNumber([]), null);
  assert.equal(pendingTollFreeNumber([{phoneNumber:null}]), null);
  for (const change of [
    {phoneNumber:'+12025550123'}, {provider:'mock'}, {sid:'PNMOCK123'},
    ...['APPROVED','TOLL_FREE_REJECTED','TOLL_FREE_NOT_SUBMITTED','ACTION_REQUIRED','CAMPAIGN_PENDING',''].map(complianceStatus=>({complianceStatus})),
  ]) {
    const other = {phoneNumber:{...pending.phoneNumber,...change}};
    assert.equal(pendingTollFreeNumber([other]), null);
    assert.equal(pendingTollFreeNumber([pending,other]), null);
  }
  assert.equal(pendingTollFreeNumber([pending,{phoneNumber:{...pending.phoneNumber,phoneNumber:'+18335550123'}}]),null);
});
