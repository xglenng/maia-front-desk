import test from 'node:test';
import assert from 'node:assert/strict';
import {NextRequest} from 'next/server';
import {middleware} from '../../../middleware';
test('isolated staging blocks provider, webhook, and cron routes while retaining signup',()=>{
  const previous=process.env.MAIA_STAGING_ISOLATED;
  process.env.MAIA_STAGING_ISOLATED='1';
  try {
    for(const path of ['/api/integrations/google/connect','/api/integrations/google/callback','/api/automations/run','/api/twilio/provision','/api/twilio/inbound','/api/compliance/registration/adopt','/api/meta/webhook','/api/payments/webhook','/api/waivers/webhooks/jotform/test']) {
      assert.equal(middleware(new NextRequest(`http://127.0.0.1:3100${path}`)).status,403,path);
    }
    assert.equal(middleware(new NextRequest('http://127.0.0.1:3100/api/auth/signup')).headers.get('x-middleware-next'),'1');
    delete process.env.MAIA_STAGING_ISOLATED;
    assert.equal(middleware(new NextRequest('http://localhost/api/twilio/inbound')).headers.get('x-middleware-next'),'1');
  } finally {
    if(previous===undefined)delete process.env.MAIA_STAGING_ISOLATED;else process.env.MAIA_STAGING_ISOLATED=previous;
  }
});

test('Square sandbox webhook exception requires every sandbox gate',()=>{
 const keys=['MAIA_STAGING_ISOLATED','MAIA_STAGING_SQUARE_SANDBOX','MAIA_SQUARE_PAYMENTS_SANDBOX_ENABLED','SQUARE_ENVIRONMENT','SQUARE_APPLICATION_ID'];
 const previous=keys.map(k=>process.env[k]);
 const valid=['1','1','true','sandbox','sandbox-test'];
 const req=()=>new NextRequest('https://staging.example/api/payments/square/webhook',{method:'POST'});
 try {
  keys.forEach((k,i)=>process.env[k]=valid[i]);
  assert.equal(middleware(req()).headers.get('x-middleware-next'),'1');
  for(const key of keys.slice(1)){const saved=process.env[key];delete process.env[key];assert.equal(middleware(req()).status,403,key);process.env[key]=saved;}
  process.env.SQUARE_ENVIRONMENT='production';assert.equal(middleware(req()).status,403);
 }finally{keys.forEach((k,i)=>{if(previous[i]===undefined)delete process.env[k];else process.env[k]=previous[i];});}
});
