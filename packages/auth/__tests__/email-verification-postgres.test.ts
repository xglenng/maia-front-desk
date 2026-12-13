import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {Pool} from 'pg';
import {NextRequest,NextResponse} from 'next/server';
import {pool} from '@/packages/db/src';
import {digest} from '../crypto';
const socket=process.env.MAIA_EMAIL_VERIFICATION_TEST_SOCKET;
test('verification protects trials and messaging, preserves existing studios and handles single-use, expiry, resends and tenant scope',{skip:!socket},async t=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[A-Za-z0-9]+$/);
 const local=new Pool({host:socket,port:55449,database:'maia_forms_test',user:process.env.USER});
 const previous={...process.env};const keys=['NEXT_PUBLIC_APP_URL','RESEND_API_KEY','AUTH_EMAIL_FROM','MAIA_STAGING_ISOLATED'];
 t.after(()=>{for(const k of keys){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}});
 try{
  assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,`${socket}/data`);
  await local.query(readFileSync('packages/db/staging/schema.sql','utf8'));
  // Exercise the additive release SQL against existing studio/user data.
  await local.query('DROP TABLE studio_email_verifications');
  const org=randomUUID(),owner=randomUUID();
  await local.query("INSERT INTO organizations(id,name,slug) VALUES($1::uuid,'Existing studio',$1::text)",[org]);
  await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,'legacy@example.test','Owner','OWNER')",[owner,org]);
  await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[owner]);
  await local.query('CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint)');
  const entries=JSON.parse(readFileSync('packages/db/drizzle/meta/_journal.json','utf8')).entries;
  for(const entry of entries.slice(0,46))await local.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[createHash('sha256').update(readFileSync('packages/db/drizzle/'+entry.tag+'.sql')).digest('hex'),entry.when]);
  const runner=createRequire(import.meta.url)(process.cwd()+'/scripts/render-email-verification-migrate.cjs');
  const connection=await local.connect();try{
   assert.deepEqual((await runner.check(connection)).pending,['0046_studio_email_verification']);
   assert.equal((await runner.apply(connection)).oldJournalPreserved,true);
   assert.deepEqual((await runner.check(connection)).pending,[]);
   assert.equal((await runner.apply(connection)).oldJournalPreserved,true,'Migration safely rechecks when already applied');
  }finally{connection.release();}
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  Object.assign(process.env,{NEXT_PUBLIC_APP_URL:'https://maia.example',RESEND_API_KEY:'synthetic',AUTH_EMAIL_FROM:'Maia <sender@example.test>'});delete process.env.MAIA_STAGING_ISOLATED;
  const sends:Array<{body:any;key:string}>=[];let fail=false;
  t.mock.method(globalThis,'fetch',async(url:any,init:any)=>{assert.equal(String(url),'https://api.resend.com/emails');sends.push({body:JSON.parse(init.body),key:new Headers(init.headers).get('idempotency-key')!});return new Response('',{status:fail?503:200});});
  const {studioEmailStatus,requestStudioEmailVerification,completeStudioEmailVerification}=await import('../email-verification.server');
  const {POST:signup}=await import('@/app/api/auth/signup/route');
  const {POST,GET}=await import('@/app/api/auth/email-verification/route');
  const {protectedRoute}=await import('../server');
  const request=(path:string,body?:unknown,cookie?:string)=>new NextRequest('https://maia.example'+path,{method:body?'POST':'GET',headers:{origin:'https://maia.example','content-type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  assert.equal((await studioEmailStatus(org)).verified,true,'Existing studio is grandfathered');
  assert.equal((await local.query('SELECT count(*)::int n FROM studio_email_verifications')).rows[0].n,0);
  const response=await signup(request('/api/auth/signup',{studioName:'New fixture',ownerName:'Owner',artistName:'Artist',email:'new@example.test',password:'synthetic-password',plan:'professional',aiAddon:true}));
  assert.equal(response.status,201);const result=await response.json(),newOrg=result.organizationId;
  const cookie=response.headers.get('set-cookie')!.split(';')[0];assert.equal(result.emailVerificationRequired,true);
  assert.equal(sends.length,1);assert.deepEqual(sends[0].body.to,['new@example.test']);
  assert.match(sends[0].body.text,/verify-email\?owner=[a-f0-9-]+&plan=professional&ai=1#token=/);
  const raw=sends[0].body.text.match(/#token=([a-f0-9]{64})/)[1];
  const row=(await local.query('SELECT * FROM studio_email_verifications WHERE organization_id=$1',[newOrg])).rows[0];assert.equal(row.token_hash,digest(raw));assert.notEqual(row.token_hash,raw);assert.equal(row.verified_at,null);
  assert.equal((await studioEmailStatus(newOrg)).verified,false);
  let called=0;const gated=protectedRoute(async()=>{called++;return NextResponse.json({ok:true});});
  for(const path of ['/api/billing','/api/onboarding','/api/twilio/provision','/api/twilio/send','/api/channels','/api/invoices','/api/integrations/meta/connect']){
   const r=await gated(request(path,{},cookie),{});assert.equal(r.status,403,path);const body=await r.json();assert.equal(body.verificationUrl||body.access?.next,'/verify-email');
  }
  assert.equal(called,0);assert.equal(sends.length,1,'Blocked actions never call providers');
  assert.equal((await gated(request('/api/billing',{organizationId:org},cookie),{})).status,403,'Cannot use an existing studio to bypass verification');
  assert.equal((await GET(request('/api/auth/email-verification',undefined,cookie))).status,200);
  assert.equal((await POST(request('/api/auth/email-verification',{action:'resend'}))).status,403);
  assert.equal((await requestStudioEmailVerification(newOrg,owner)).sent,false,'Foreign studio owner cannot resend');
  assert.equal((await requestStudioEmailVerification(newOrg,row.owner_id)).sent,false,'Immediate resend observes cooldown');
  assert.equal(sends.length,1);
  assert.equal(await completeStudioEmailVerification('f'.repeat(64)),false);
  await local.query("UPDATE studio_email_verifications SET expires_at=now()-interval '1 second' WHERE organization_id=$1",[newOrg]);
  assert.equal(await completeStudioEmailVerification(raw),false,'Expired links fail');
  await local.query("UPDATE studio_email_verifications SET last_requested_at=now()-interval '2 minutes' WHERE organization_id=$1",[newOrg]);
  await Promise.all([requestStudioEmailVerification(newOrg,row.owner_id),requestStudioEmailVerification(newOrg,row.owner_id)]);assert.equal(sends.length,2,'Concurrent resends send once');
  const {verificationAccountMismatch}=await import('../email-verification.server');
  const second=sends[1].body.text.match(/#token=([a-f0-9]{64})/)[1];assert.equal(await completeStudioEmailVerification(raw),false,'Resend invalidates old link');
  const legacySession='a'.repeat(64);
  await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[digest(legacySession),owner]);
  const wrongAccount=await POST(request('/api/auth/email-verification',{action:'complete',token:second},'inkflow_session='+legacySession));
  assert.equal(wrongAccount.status,409);
  assert.equal((await wrongAccount.json()).code,'ACCOUNT_MISMATCH');
  assert.equal((await studioEmailStatus(newOrg)).verified,false,'Mismatch does not verify or consume the link');
  assert.equal((await local.query('SELECT user_id FROM auth_sessions WHERE token_hash=$1',[digest(legacySession)])).rows[0].user_id,owner,'Mismatch never reassigns a session');
  assert.equal(await verificationAccountMismatch(second,{ownerId:owner,organizationId:org}),true);
  assert.equal(await verificationAccountMismatch(second,{ownerId:row.owner_id,organizationId:newOrg}),false);
  assert.equal(await completeStudioEmailVerification(second,{ownerId:owner,organizationId:org}),false,'A different signed-in studio cannot redeem this link');
  const answers=await Promise.all([completeStudioEmailVerification(second),completeStudioEmailVerification(second)]);assert.deepEqual(answers.sort(),[false,true]);assert.equal((await studioEmailStatus(newOrg)).verified,true);
  // Email verification alone does not unlock messaging; card-backed access is tested separately.
  await local.query("UPDATE users SET email='changed@example.test' WHERE id=$1",[row.owner_id]);assert.equal((await studioEmailStatus(newOrg)).verified,false,'Changing email requires re-verification');
  await local.query("UPDATE studio_email_verifications SET last_requested_at=now()-interval '2 minutes' WHERE organization_id=$1",[newOrg]);fail=true;
  const delivery=await requestStudioEmailVerification(newOrg,row.owner_id);assert.equal(delivery.deliveryFailed,true);assert.equal((await studioEmailStatus(newOrg)).verified,false);
  const third=sends[2].body.text.match(/#token=([a-f0-9]{64})/)[1];assert.deepEqual(sends[2].body.to,['changed@example.test']);assert.equal(await completeStudioEmailVerification(third),true,'Ambiguous delivery retains a usable token');
  const badOrigin=new NextRequest('https://maia.example/api/auth/email-verification',{method:'POST',headers:{origin:'https://attacker.example'},body:JSON.stringify({action:'complete',token:third})});assert.equal((await POST(badOrigin)).status,403);
  await assert.rejects(local.query('INSERT INTO studio_email_verifications(organization_id,owner_id,email) VALUES($1,$2,$3)',[org,row.owner_id,'fake@example.test']),/foreign key/);
  assert.equal((await local.query('SELECT count(*)::int n FROM messages')).rows[0].n,0,'No customer messages');
 }finally{await local.end();}
});
