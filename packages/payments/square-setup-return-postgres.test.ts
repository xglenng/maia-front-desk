import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
import {GET} from '@/app/api/payments/artists/square/connect/route';
const container=process.env.MAIA_SETUP_RESUME_TEST_CONTAINER;
test('Square canonical-host return retains setup context and owner isolation without provider calls',{skip:!container},async t=>{
 assert.match(container!,/^[a-f0-9]{64}$/);assert.equal(execFileSync('docker',['inspect','--format','{{index .Config.Labels "maia-purpose"}}',container!],{encoding:'utf8'}).trim(),'setup-resume-preview');
 const mapping=execFileSync('docker',['port',container!,'5432/tcp'],{encoding:'utf8'}).trim();assert.match(mapping,/^127\.0\.0\.1:\d+$/);
 const schema='resume_'+randomUUID().replaceAll('-',''),local=new Pool({host:'127.0.0.1',port:Number(mapping.split(':')[1]),database:'maia_forms_test',user:process.env.USER,options:`-c search_path=${schema}`,max:5});
 const env={MAIA_ARTIST_PAYMENT_PROCESSORS_ENABLED:'true',MAIA_SQUARE_PAYMENTS_SANDBOX_ENABLED:'true',SQUARE_ENVIRONMENT:'sandbox',SQUARE_APPLICATION_ID:'sandbox-synthetic',SQUARE_REDIRECT_URI:'https://canonical.example/api/integrations/square/callback'};
 const previous=Object.keys(env).map(key=>process.env[key]);Object.assign(process.env,env);
 try{
  await local.query(`CREATE SCHEMA ${schema}`);await local.query(readFileSync('packages/db/staging/schema.sql','utf8').replaceAll('"public".',`"${schema}".`));
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));t.mock.method(globalThis,'fetch',async()=>{throw Error('Provider calls forbidden');});
  const org=randomUUID(),other=randomUUID(),owner=randomUUID(),foreign=randomUUID(),artist=randomUUID();
  for(const [tenant,user,cookie] of [[org,owner,'a'],[other,foreign,'b']]){
   await local.query("INSERT INTO organizations(id,name,slug) VALUES($1,'Synthetic',$2)",[tenant,tenant]);
   await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,$3,'Owner','OWNER')",[user,tenant,`${cookie}@example.test`]);
   await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[user]);
   await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(cookie.repeat(64)).digest('hex'),user]);
  }
  await local.query("INSERT INTO artists(id,organization_id,user_id,display_name,ai_mode) VALUES($1,$2,$3,'Synthetic','DRAFT')",[artist,org,owner]);
  const request=(cookie:string,context='onboardingStep=payments&onboardingItem=payments')=>new NextRequest(`https://alternate.example/api/payments/artists/square/connect?artistId=${artist}&${context}`,{headers:{host:'alternate.example',cookie:`inkflow_session=${cookie.repeat(64)}`}});
  const response=await GET(request('a'),undefined);assert.equal(response.status,307);assert.equal(response.headers.get('location'),`https://canonical.example/settings/payments?artistId=${artist}&onboardingStep=payments&onboardingItem=payments`);
  const invalid=await GET(request('a','onboardingStep=https://evil.example&onboardingItem=payments'),undefined);assert.equal(invalid.headers.get('location'),`https://canonical.example/settings/payments?artistId=${artist}`);
  assert.equal((await GET(request('b'),undefined)).status,404);assert.equal((await GET(request('c'),undefined)).status,401);
  assert.equal((await local.query('SELECT count(*)::int n FROM auth_oauth_states')).rows[0].n,0);
  assert.equal((await local.query('SELECT count(*)::int n FROM square_payment_connections')).rows[0].n,0);
  assert.equal((await local.query('SELECT count(*)::int n FROM messages')).rows[0].n,0);assert.equal((await local.query('SELECT count(*)::int n FROM appointments')).rows[0].n,0);
 }finally{await local.query(`DROP SCHEMA ${schema} CASCADE`);await local.end();Object.keys(env).forEach((key,i)=>{if(previous[i]===undefined)delete process.env[key];else process.env[key]=previous[i];});}
});
