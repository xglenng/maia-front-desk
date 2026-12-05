const {test}=require('node:test');const assert=require('node:assert/strict');const {validate}=require('./square-staging-guard.cjs');
const env={DATABASE_URL:'postgres://test:synthetic@staging.internal/maia_square_staging',MAIA_SQUARE_DATABASE_HOST:'staging.internal',MAIA_STAGING_ISOLATED:'1',SQUARE_ENVIRONMENT:'sandbox',SQUARE_APPLICATION_ID:'sandbox-test',AI_PROVIDER:'mock',TWILIO_PROVISION_MODE:'mock',MAIA_STRIPE_CONNECT_ENABLED:'false'};
test('dedicated synthetic database and sandbox accepted',()=>assert.equal(validate(env).pathname,'/maia_square_staging'));
for(const [key,value] of Object.entries({DATABASE_URL:'postgres://test:synthetic@production.internal/maia_render_production',SQUARE_ENVIRONMENT:'production',SQUARE_APPLICATION_ID:'live-app',STRIPE_SECRET_KEY:'sk_test_example',TWILIO_AUTH_TOKEN:'example',RENDER_SERVICE_ID:'production',AI_PROVIDER:'openai'}))test(`rejects unsafe ${key}`,()=>assert.throws(()=>validate({...env,[key]:value})));

test('explicit Stripe test mode requires a test key and refuses live credentials',()=>{
 const combined={...env,MAIA_STAGING_STRIPE_SANDBOX:'1',MAIA_STRIPE_CONNECT_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_synthetic'};
 assert.ok(validate(combined));
 assert.throws(()=>validate({...combined,STRIPE_SECRET_KEY:'sk_live_synthetic'}));
 assert.throws(()=>validate({...combined,STRIPE_SECRET_KEY:''}));
 assert.throws(()=>validate({...combined,STRIPE_PUBLISHABLE_KEY:'pk_live_synthetic'}));
});
