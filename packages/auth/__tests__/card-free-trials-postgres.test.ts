import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {NextRequest,NextResponse} from 'next/server';
import type Stripe from 'stripe';
import {pool} from '@/packages/db/src';
import {digest,token} from '../crypto';
const socket=process.env.MAIA_CARD_FREE_TEST_SOCKET;
test('card-free signup, verification, expiration, pilot isolation/revocation and checkout keep records safe',{skip:!socket},async t=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[A-Za-z0-9]+$/);
 const local=new Pool({host:socket,port:55449,database:'maia_forms_test',user:process.env.USER});
 const saved={...process.env};const keys=['STRIPE_SECRET_KEY','NEXT_PUBLIC_APP_URL','RESEND_API_KEY','AUTH_EMAIL_FROM','MAIA_STAGING_ISOLATED','MAIA_TIERED_BILLING_STARTS_AT','PLATFORM_ADMIN_USER_IDS'];
 t.after(()=>{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}});
 try{
  assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,`${socket}/data`);
  await local.query(readFileSync('packages/db/staging/schema.sql','utf8'));
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  Object.assign(process.env,{NEXT_PUBLIC_APP_URL:'https://maia.example',RESEND_API_KEY:'synthetic',AUTH_EMAIL_FROM:'test@example.test',MAIA_TIERED_BILLING_STARTS_AT:'2000-01-01T00:00:00Z'});delete process.env.STRIPE_SECRET_KEY;delete process.env.MAIA_STAGING_ISOLATED;
  let verification='';t.mock.method(globalThis,'fetch',async(url:any,init:any)=>{assert.equal(String(url),'https://api.resend.com/emails');const b=JSON.parse(init.body);assert.deepEqual(b.to,['trial@example.test']);verification=b.text.match(/#token=([a-f0-9]{64})/)[1];return Response.json({id:'synthetic'});});
  const {POST:signup}=await import('@/app/api/auth/signup/route');const {POST:verifyEmail}=await import('@/app/api/auth/email-verification/route');
  const {studioAccess,requireStudioAccess}=await import('@/packages/billing/access.server');const {studioFeatures}=await import('@/packages/billing/features.server');
  const {localTrialStatus}=await import('@/packages/billing/trials.server');const {protectedRoute}=await import('../server');
  const {POST:redeem}=await import('@/app/api/billing/pilot/route');const {POST:manage,GET:list}=await import('@/app/api/platform/pilot-passes/route');
  function request(path:string,raw:string,body?:any){return new NextRequest('https://maia.example'+path,{method:body?'POST':'GET',headers:{origin:'https://maia.example',cookie:'inkflow_session='+raw,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});}
  const response=await signup(request('/api/auth/signup','',{studioName:'Fresh trial',ownerName:'Trial Owner',artistName:'Trial Artist',email:'trial@example.test',password:'synthetic-password', contactPhone: '3035550123',plan:'starter',aiAddon:true}));
  assert.equal(response.status,201);const b=await response.json(),org=b.organizationId;const raw=response.headers.get('set-cookie')!.match(/inkflow_session=([a-f0-9]+)/)![1];
  const trial=(await localTrialStatus(org)).trial!;assert.equal(trial.startedAt,null);assert.equal(trial.planId,'starter');assert.equal(trial.aiAddon,true);
  assert.equal((await studioAccess(org)).state,'verify_email');
  const owner=(await local.query('SELECT owner_id FROM studio_trials WHERE organization_id=$1',[org])).rows[0].owner_id;
  const otherOrg=randomUUID(),otherOwner=randomUUID(),otherToken=token();
  await local.query("INSERT INTO organizations(id,name,slug) VALUES($1::uuid,'Wrong-session fixture',$1::text)",[otherOrg]);
  await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,'wrong-session@example.test','Other owner','OWNER')",[otherOwner,otherOrg]);
  await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[otherOwner]);
  await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[digest(otherToken),otherOwner]);
  const mismatch=await verifyEmail(request('/api/auth/email-verification',otherToken,{action:'complete',token:verification}));
  assert.equal(mismatch.status,409);assert.equal((await mismatch.json()).code,'ACCOUNT_MISMATCH');
  assert.equal((await localTrialStatus(org)).trial!.startedAt,null,'Wrong session cannot start the trial');
  assert.deepEqual(await Promise.all([verifyEmail(request('/api/auth/email-verification',raw,{action:'complete',token:verification})),verifyEmail(request('/api/auth/email-verification',raw,{action:'complete',token:verification}))]).then(r=>r.map(x=>x.status).sort()),[200,400]);
  const {GET:session}=await import('@/app/api/auth/session/route');
  const signedIn=await (await session(request('/api/auth/session',raw))).json();
  assert.equal(signedIn.user.id,owner);assert.equal(signedIn.user.organization_id,org);
  assert.equal(signedIn.access.state,'ready');assert.equal(signedIn.access.grant.planId,'starter');
  assert.equal(signedIn.access.grant.aiAddon,true);assert.equal(signedIn.access.next,'/');
  assert.equal(signedIn.welcomePending, true);
  assert.equal((await (await session(request('/api/auth/session',otherToken))).json()).welcomePending, false);
  const {PUT: welcome} = await import('@/app/api/onboarding/welcome/route');
  const saveWelcome = (body: object) => welcome(new NextRequest('https://maia.example/api/onboarding/welcome', {
    method: 'PUT', headers: { origin: 'https://maia.example', cookie: 'inkflow_session='+raw, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }), undefined);
  assert.equal((await saveWelcome({ industries: ['NAILS'], source: 'search', organizationId: otherOrg })).status, 403);
  assert.equal((await saveWelcome({ industries: ['NAILS', 'NAILS'], source: null })).status, 400);
  assert.equal((await saveWelcome({ industries: ['NAILS', 'LASHES'], source: 'instagram_ad' })).status, 200);
  assert.equal((await saveWelcome({ industries: ['OTHER'], source: null })).status, 200);
  assert.deepEqual((await local.query('SELECT industries, signup_source, welcome_pending FROM organizations WHERE id=$1', [org])).rows[0], {
    industries: ['NAILS', 'LASHES'], signup_source: 'instagram_ad', welcome_pending: false,
  });
  const active=(await localTrialStatus(org)).trial!;assert.equal(Date.parse(active.expiresAt!)-Date.parse(active.startedAt!),30*86400000);
  for(let n=0;n<3;n++){assert.equal((await studioAccess(org)).state,'ready');assert.equal((await localTrialStatus(org)).trial!.startedAt,active.startedAt);}
  assert.deepEqual(await studioFeatures(org),{consentForms:false,aiReplies:true,planId:'starter',legacy:false});
  assert.equal((await local.query('SELECT ai_mode FROM artists WHERE organization_id=$1',[org])).rows[0].ai_mode,'DRAFT');
  const handler=protectedRoute(async()=>NextResponse.json({ok:true}));
  assert.equal((await handler(request('/api/appointments',raw,{startsAt:'2099-01-01'}),{})).status,200);
  // The isolated test handler does not create appointments.
  const admin=randomUUID(),adminRaw=token(),foreign=randomUUID(),foreignOwner=randomUUID(),foreignRaw=token();
  await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,NULL,'admin@example.test','Operator','PLATFORM_ADMIN')",[admin]);
  await local.query("INSERT INTO organizations(id,name,slug) VALUES($1::uuid,'Other',$1::text)",[foreign]);
  await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,'foreign@example.test','Other Owner','OWNER')",[foreignOwner,foreign]);
  for(const [id,session] of [[admin,adminRaw],[foreignOwner,foreignRaw]]){await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[id]);await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[digest(session),id]);}
  process.env.PLATFORM_ADMIN_USER_IDS=admin;
  const issue={action:'ISSUE',organizationId:org,plan:'starter',aiAddon:true,expiresAt:new Date(Date.now()+10*86400000).toISOString()};
  assert.equal((await manage(request('/api/platform/pilot-passes',raw,issue))).status,403);
  assert.equal((await manage(request('/api/platform/pilot-passes',foreignRaw,issue))).status,403);
  const created=await manage(request('/api/platform/pilot-passes',adminRaw,issue));assert.equal(created.status,200);const pass=await created.json();
  const stored=(await local.query('SELECT code_hash FROM studio_pilot_passes WHERE id=$1',[pass.id])).rows[0];assert.equal(stored.code_hash,digest(pass.code));assert.notEqual(stored.code_hash,pass.code);
  const listed=await list(request('/api/platform/pilot-passes?organizationId='+org,adminRaw));assert.equal(JSON.stringify(await listed.json()).includes(pass.code),false,'Raw pass is never listed again');
  assert.equal((await redeem(request('/api/billing/pilot',foreignRaw,{code:pass.code} ),{})).status,400);
  assert.equal((await redeem(request('/api/billing/pilot',raw,{code:pass.code,organizationId:foreign}),{})).status,403);
  await local.query("UPDATE studio_trials SET started_at=now()-interval '31 days',expires_at=now()-interval '1 day' WHERE organization_id=$1",[org]);
  assert.equal((await studioAccess(org)).state,'trial_expired');assert.equal((await handler(request('/api/inbox',raw),{})).status,200);
  for(const p of ['/api/inbox/id/messages','/api/appointments','/api/invoices'])assert.equal((await handler(request(p,raw,{}),{})).status,403,p);
  await assert.rejects(requireStudioAccess(org));
  assert.equal((await redeem(request('/api/billing/pilot',raw,{code:pass.code}),{})).status,200);
  const redeemedAt=(await local.query('SELECT redeemed_at FROM studio_pilot_passes WHERE id=$1',[pass.id])).rows[0].redeemed_at;
  assert.equal((await redeem(request('/api/billing/pilot',raw,{code:pass.code}),{})).status,200);
  assert.deepEqual((await local.query('SELECT redeemed_at FROM studio_pilot_passes WHERE id=$1',[pass.id])).rows[0].redeemed_at,redeemedAt);
  assert.equal((await studioAccess(org)).grant!.source,'pilot');assert.equal((await studioFeatures(org)).consentForms,false);
  assert.equal((await manage(request('/api/platform/pilot-passes',adminRaw,{action:'REVOKE',organizationId:foreign,id:pass.id}))).status,404);
  assert.equal((await manage(request('/api/platform/pilot-passes',adminRaw,{action:'REVOKE',organizationId:org,id:pass.id}))).status,200);
  assert.equal((await studioAccess(org)).state,'trial_expired');
  const expired=await manage(request('/api/platform/pilot-passes',adminRaw,{...issue,expiresAt:new Date(Date.now()-86400000).toISOString()}));assert.equal(expired.status,400);
  const temporary=await (await manage(request('/api/platform/pilot-passes',adminRaw,issue))).json();
  assert.equal((await redeem(request('/api/billing/pilot',raw,{code:temporary.code}),{})).status,200);
  await local.query("UPDATE studio_pilot_passes SET expires_at=now()-interval '1 minute',created_at=now()-interval '2 days' WHERE id=$1",[temporary.id]);
  assert.equal((await studioAccess(org)).state,'trial_expired','Redeemed pilot expires without a grace window');
  assert.equal((await redeem(request('/api/billing/pilot',raw,{code:temporary.code}),{})).status,400);
  for(let i=0;i<10;i++)await redeem(request('/api/billing/pilot',raw,{code:'MAIA-PILOT-'+token()}),{});
  assert.equal((await redeem(request('/api/billing/pilot',raw,{code:temporary.code}),{})).status,429,'Pass attempts are limited per studio');

  assert.equal((await studioAccess(foreign)).legacy,true,'Unenrolled existing studios retain access');
  // Checkout is fully mocked: assert parameters without payments or provider requests.
  const {openSubscriptionCheckout}=await import('@/packages/billing/checkout.server');const {billingConfiguration}=await import('@/packages/billing/policy');
  const config=billingConfiguration({STRIPE_SECRET_KEY:'sk_test_synthetic',MAIA_TIERED_BILLING_STARTS_AT:'2000-01-01T00:00:00Z',NEXT_PUBLIC_APP_URL:'https://maia.example',MAIA_STRIPE_STARTER_PRICE_ID:'price_base'});
  const inputs:any[]=[];const stripe={prices:{retrieve:async()=>({active:true,livemode:false,currency:'usd',unit_amount:3000,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}})},customers:{search:async()=>({data:[]}),create:async()=>({id:'cus_trial',metadata:{maiaBillingStudio:org}})},subscriptions:{list:async()=>({data:[]})},checkout:{sessions:{list:async()=>({data:[]}),create:async(input:any)=>{inputs.push(input);return {url:'https://checkout.stripe.com/synthetic'};}}}} as unknown as Stripe;
  const user={id:owner,organization_id:org,role:'OWNER',name:'Owner',email:'trial@example.test'};
  await openSubscriptionCheckout(user,{plan:'starter'},stripe,config);assert.equal(inputs[0].subscription_data.trial_period_days,undefined);assert.equal(inputs[0].subscription_data.trial_end,undefined,'Expired local trials do not get a new Stripe trial');
  for(const remaining of [20,1]){await local.query(`UPDATE studio_trials SET started_at=now()-interval '${30-remaining} days',expires_at=now()+interval '${remaining} days' WHERE organization_id=$1`,[org]);await openSubscriptionCheckout(user,{plan:'starter'},stripe,config);const params=inputs.at(-1).subscription_data;const end=Math.floor(new Date((await local.query('SELECT expires_at FROM studio_trials WHERE organization_id=$1',[org])).rows[0].expires_at).getTime()/1000);assert.equal(params.trial_period_days,undefined);assert.equal(remaining===1?params.billing_cycle_anchor:params.trial_end,end);if(remaining===1)assert.equal(params.proration_behavior,'none');}
  assert.equal((await local.query('SELECT count(*)::int n FROM appointments WHERE organization_id=$1',[org])).rows[0].n,0);
  assert.equal((await local.query('SELECT count(*)::int n FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE organization_id=$1)',[org])).rows[0].n,0);
 }finally{await local.end();}
});

test('0047 migration is additive, preserves existing studios and historical journal, and safely rechecks',{skip:!socket},async()=>{
 const {createRequire}=await import('node:module');const {createHash}=await import('node:crypto');
 const local=new Pool({host:socket,port:55449,database:'maia_forms_test',user:process.env.USER});
 try{
  assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,`${socket}/data`);
  const snapshot=async()=>JSON.stringify((await local.query('SELECT id,organization_id,display_name,ai_mode FROM artists ORDER BY id')).rows);
  const before=await snapshot();await local.query('DROP TABLE studio_pilot_passes;DROP TABLE studio_trials;CREATE SCHEMA drizzle;CREATE TABLE drizzle.__drizzle_migrations(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint)');
  const entries=JSON.parse(readFileSync('packages/db/drizzle/meta/_journal.json','utf8')).entries;
  for(const entry of entries.slice(0,47))await local.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[createHash('sha256').update(readFileSync('packages/db/drizzle/'+entry.tag+'.sql')).digest('hex'),entry.when]);
  const runner=createRequire(import.meta.url)(process.cwd()+'/scripts/render-card-free-trial-migrate.cjs');const c=await local.connect();try{
   assert.deepEqual((await runner.check(c)).pending,['0047_card_free_trials']);assert.equal((await runner.apply(c)).oldJournalPreserved,true);assert.deepEqual((await runner.check(c)).pending,[]);assert.equal((await runner.apply(c)).oldJournalPreserved,true);
  }finally{c.release();}
  assert.equal(await snapshot(),before);assert.equal((await local.query('SELECT count(*)::int n FROM studio_trials')).rows[0].n,0,'Existing studios are never backfilled');
 }finally{await local.end();}
});
