import test from 'node:test';
import assert from 'node:assert/strict';
import {setupReturnPath,setupLoginHref} from '../setup-return';
import {squarePaymentSetupPath} from '@/packages/payments/setup-return';
const artist='11111111-1111-4111-8111-111111111111';
test('login preserves a validated setup step and the selected payment artist',()=>{
 const setup='/onboarding?step=payments&item=payments&artistId='+artist;
 assert.equal(setupReturnPath(setup),setup);
 assert.equal(setupLoginHref(setup),'/login?next='+encodeURIComponent(setup));
 const payment=squarePaymentSetupPath(artist,true);
 assert.equal(setupReturnPath(payment),payment);
 assert.equal(setupReturnPath('/settings/payments?welcome=1'),'/settings/payments?welcome=1');
 assert.equal(setupReturnPath('/onboarding?advanced=1'),'/onboarding?advanced=1');
 assert.equal(setupReturnPath('/onboarding?step=calendar&item=scheduling'),'/onboarding?step=calendar&item=scheduling');
});
test('return navigation strips provider credentials and untrusted destinations',()=>{
 for(const path of ['https://evil.example/onboarding','//evil.example/onboarding','/\\evil.example/onboarding','javascript:alert(1)','/api/payments/artists/square/connect?artistId='+artist,'/api/integrations/square/callback?code=SECRET&state=SECRET'])assert.equal(setupReturnPath(path),'/');
 assert.equal(setupReturnPath('/onboarding?step=payments&item=payments&code=SECRET&state=SECRET'),'/onboarding?step=payments&item=payments');
 assert.equal(setupReturnPath('/onboarding?next=https://evil.example'),'/');
 assert.equal(setupReturnPath('/settings/payments?artistId=other&onboardingStep=studio&onboardingItem=payments&code=SECRET'),'/settings/payments');
 assert.equal(setupReturnPath('/onboarding?step=payments&item=services'),'/onboarding?step=payments');
 assert.equal(squarePaymentSetupPath(artist,false),'/settings/payments?artistId='+artist);
});
