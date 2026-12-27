import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
import {defaultWebsiteDesign} from '../website-design';
const container=process.env.MAIA_WEBSITE_DESIGN_TEST_CONTAINER;
test('website design migration, private drafts, explicit publishing and AI failure paths preserve tenant sites',{skip:!container},async t=>{
 assert.match(container!,/^[a-f0-9]{64}$/);assert.equal(execFileSync('docker',['inspect','--format','{{index .Config.Labels "maia-purpose"}}',container!],{encoding:'utf8'}).trim(),'website-design-integration');
 const mapping=execFileSync('docker',['port',container!,'5432/tcp'],{encoding:'utf8'}).trim();assert.match(mapping,/^127\.0\.0\.1:\d+$/);
 const schema='design_'+randomUUID().replaceAll('-',''),local=new Pool({host:'127.0.0.1',port:Number(mapping.split(':')[1]),database:'maia_forms_test',user:process.env.USER,options:`-c search_path=${schema}`,max:8});
 const env={OPENAI_API_KEY:'synthetic-never-live',OPENAI_MODEL:'gpt-4.1-mini',MAIA_TIERED_BILLING_STARTS_AT:'2000-01-01T00:00:00Z'};const previous=Object.keys(env).map(k=>process.env[k]);Object.assign(process.env,env);
 let calls=0,mode='ok';const style={layout:'minimal',typography:'sans',alignment:'center',corners:'soft'};
 try{
  await local.query(`CREATE SCHEMA ${schema}`);await local.query(readFileSync('packages/db/staging/schema.sql','utf8').replaceAll('"public".',`"${schema}".`));
  await local.query('DROP TABLE studio_website_designs;CREATE SCHEMA drizzle;CREATE TABLE drizzle.__drizzle_migrations(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint)');
  const history=require('../../../scripts/migration-history-policy.cjs');for(const entry of history.entries.slice(0,49))await local.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[history.migrationHash(entry),entry.when]);
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  t.mock.method(globalThis,'fetch',async(url:RequestInfo|URL,init?:RequestInit)=>{calls++;assert.ok(String(url).startsWith('https://api.openai.com/'));const body=JSON.parse(String(init?.body));const sent=JSON.stringify(body);assert.ok(sent.includes('BARBER'));assert.ok(sent.includes('Synthetic public studio'));assert.ok(!sent.includes('@example.test'));if(mode==='fail')return Response.json({error:{message:'synthetic failure'}},{status:503});return Response.json({id:'chatcmpl-local',object:'chat.completion',created:1,model:'gpt-4.1-mini',choices:[{index:0,message:{role:'assistant',content:mode==='invalid'?'<script>invalid</script>':JSON.stringify(style)},finish_reason:'stop'}],usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2}});});
  const org=randomUUID(),other=randomUUID(),owner=randomUUID(),otherOwner=randomUUID(),staff=randomUUID();
  for(const [tenant,user,cookie,ai] of [[org,owner,'a',true],[other,otherOwner,'b',false]] as const){
   await local.query("INSERT INTO organizations(id,name,public_name,slug,industries) VALUES($1,'Private legal name','Synthetic public studio',$2,$3)",[tenant,tenant,JSON.stringify(['BARBER'])]);
   await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,$3,'Owner','OWNER')",[user,tenant,`${cookie}@example.test`]);
   await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[user]);
   await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(cookie.repeat(64)).digest('hex'),user]);
   await local.query("INSERT INTO artists(organization_id,user_id,display_name,ai_mode) VALUES($1,$2,'Synthetic','DRAFT')",[tenant,user]);
   await local.query("INSERT INTO studio_email_verifications(organization_id,owner_id,email,verified_at) VALUES($1,$2,$3,now())",[tenant,user,`${cookie}@example.test`]);
   await local.query("INSERT INTO studio_trials(organization_id,owner_id,plan_id,ai_addon,started_at,expires_at) VALUES($1,$2,'starter',$3,now(),now()+interval '30 days')",[tenant,user,ai]);
  }
  await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,'staff@example.test','Staff','ARTIST')",[staff,org]);await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[staff]);await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update('c'.repeat(64)).digest('hex'),staff]);
  const {publicStudioSite}=await import('../public-site.server');assert.equal((await publicStudioSite(org))?.design,null);
  const orgBefore=(await local.query('SELECT * FROM organizations ORDER BY id')).rows,journalBefore=(await local.query('SELECT * FROM drizzle.__drizzle_migrations ORDER BY id')).rows;
  const migration=require('../../../scripts/render-website-design-migrate.cjs');assert.deepEqual((await migration.check(local)).pending,['0049_studio_website_designs']);await migration.apply(local);await migration.apply(local);
  assert.deepEqual((await local.query('SELECT * FROM organizations ORDER BY id')).rows,orgBefore);assert.deepEqual((await local.query('SELECT * FROM drizzle.__drizzle_migrations ORDER BY id')).rows.slice(0,journalBefore.length),journalBefore);
  const {GET,POST}=await import('@/app/api/studio/website/design/route');
  const request=(cookie:string,body?:unknown,origin='http://localhost')=>new NextRequest('http://localhost/api/studio/website/design',{method:body?'POST':'GET',headers:{origin,cookie:`inkflow_session=${cookie.repeat(64)}`,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  assert.equal((await GET(request('z'))).status,401);assert.equal((await GET(request('c'))).status,403);
  const manual={action:'SAVE_DRAFT',version:0,design:defaultWebsiteDesign};
  assert.equal((await POST(request('a',manual,'https://evil.example'))).status,403);assert.equal((await POST(request('a',{...manual,organizationId:other}))).status,400);
  assert.equal((await POST(request('a',{...manual,design:{...defaultWebsiteDesign,colors:['#000000','#ffffff','#111111','#222222']}}))).status,400);
  assert.equal((await POST(request('a',manual))).status,200);assert.equal((await publicStudioSite(org))?.design,null);assert.deepEqual((await publicStudioSite(org,{organization_id:org,role:'OWNER'}))?.design,defaultWebsiteDesign);assert.equal(await publicStudioSite(org,{organization_id:other,role:'OWNER'}),null);
  const generate={action:'GENERATE',version:1,colors:['#123456','#ffffff'],ideas:'Minimal barber design'};
  const generated=await POST(request('a',generate));assert.equal(generated.status,200,await generated.clone().text());const draft=(await generated.json()).draft;assert.deepEqual(draft,{...style,colors:generate.colors});assert.equal(calls,1);
  assert.equal((await publicStudioSite(org))?.design,null);assert.equal((await POST(request('a',{action:'PUBLISH',version:2}))).status,400);assert.equal((await POST(request('a',{action:'PUBLISH',version:1,reviewed:true}))).status,409);
  assert.equal((await POST(request('a',{action:'PUBLISH',version:2,reviewed:true}))).status,200);assert.deepEqual((await publicStudioSite(org))?.design,draft);
  const racing=await Promise.all([POST(request('a',{...manual,version:3})),POST(request('a',{...manual,version:3}))]);assert.deepEqual(racing.map(r=>r.status).sort(),[200,409]);assert.deepEqual((await publicStudioSite(org))?.design,draft);
  mode='fail';assert.equal((await POST(request('a',{...generate,version:4}))).status,503);mode='invalid';assert.equal((await POST(request('a',{...generate,version:4}))).status,503);assert.equal((await POST(request('a',{...generate,version:4}))).status,429);assert.equal(calls,3);
  assert.deepEqual((await publicStudioSite(org))?.design,draft);assert.equal((await POST(request('b',{...generate,version:0}))).status,403);assert.equal((await POST(request('b',manual))).status,200);assert.equal((await publicStudioSite(other))?.design,null);
  assert.equal((await local.query('SELECT count(*)::int n FROM messages')).rows[0].n,0);assert.equal((await local.query('SELECT count(*)::int n FROM appointments')).rows[0].n,0);assert.equal((await local.query("SELECT bool_and(ai_mode='DRAFT') draft FROM artists")).rows[0].draft,true);
 }finally{await local.query(`DROP SCHEMA ${schema} CASCADE;DROP SCHEMA drizzle CASCADE`);await local.end();Object.keys(env).forEach((key,i)=>{if(previous[i]===undefined)delete process.env[key];else process.env[key]=previous[i];});}
});
