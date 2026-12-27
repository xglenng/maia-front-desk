import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
import {buildRequestStarter} from '../request-starters';
const container=process.env.MAIA_WEBSITE_REQUEST_TEST_CONTAINER;
test('website request drafts require publication; 0048 preserves existing forms and journal; new categories submit safely',{skip:!container},async t=>{
 assert.match(container!,/^[a-f0-9]{64}$/);
 assert.equal(execFileSync('docker',['inspect','--format','{{index .Config.Labels "maia-purpose"}}',container!],{encoding:'utf8'}).trim(),'website-request-integration');
 const mapping=execFileSync('docker',['port',container!,'5432/tcp'],{encoding:'utf8'}).trim();assert.match(mapping,/^127\.0\.0\.1:\d+$/);
 const schema='website_'+randomUUID().replaceAll('-','');
 const local=new Pool({host:'127.0.0.1',port:Number(mapping.split(':')[1]),user:'postgres',password:'synthetic-local-only',database:'maia_website_request_test',options:`-c search_path=${schema}`,max:8});
 const oldKey=process.env.COMPLIANCE_ENCRYPTION_KEY;process.env.COMPLIANCE_ENCRYPTION_KEY=randomBytes(32).toString('base64');
 try{
  await local.query(`CREATE SCHEMA ${schema}`);
  await local.query(readFileSync('packages/db/staging/schema.sql','utf8').replaceAll('"public".',`"${schema}".`));
  for(const table of ['request_forms','request_submissions'])await local.query(`ALTER TABLE ${table} DROP CONSTRAINT ${table}_type_check;ALTER TABLE ${table} ADD CONSTRAINT ${table}_type_check CHECK(request_type IN ('PIERCING_REQUEST','TATTOO_REQUEST','HAIR_REQUEST','NAILS_REQUEST','ESTHETICS_REQUEST'))`);
  await local.query('CREATE SCHEMA drizzle;CREATE TABLE drizzle.__drizzle_migrations(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint)');
  const history=require('../../../scripts/migration-history-policy.cjs');
  for(const entry of history.entries.slice(0,48))await local.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[history.migrationHash(entry),entry.when]);
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  t.mock.method(globalThis,'fetch',async()=>{throw Error('External provider calls forbidden');});
  const org=randomUUID(),other=randomUUID(),owner=randomUUID(),foreignOwner=randomUUID(),artist=randomUUID();
  await local.query("INSERT INTO organizations(id,name,slug,industries,request_forms_enabled) VALUES($1,'Website Test','website-test',$3,true),($2,'Other Studio','other-website','[]',true)",[org,other,JSON.stringify(['BARBER','MASSAGE'])]);
  for(const [id,tenant,cookie] of [[owner,org,'a'],[foreignOwner,other,'b']]){
   await local.query("INSERT INTO users(id,organization_id,name,email,role) VALUES($1,$2,'Test Owner',$3,'OWNER')",[id,tenant,`${cookie}@example.test`]);
   await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[id]);
   await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(cookie.repeat(64)).digest('hex'),id]);
  }
  await local.query("INSERT INTO artists(id,organization_id,user_id,display_name,ai_mode) VALUES($1,$2,$3,'Test Provider','DRAFT')",[artist,org,owner]);
  const {GET,POST}=await import('@/app/api/request-forms/route');
  const {GET:readPublic,POST:submit}=await import('@/app/api/public/request-forms/route');
  const {publicStudioSite}=await import('@/packages/studio/public-site.server');
  const request=(cookie:string,body?:unknown)=>new NextRequest('http://localhost/api/request-forms',{method:body?'POST':'GET',headers:{origin:'http://localhost',cookie:`inkflow_session=${cookie.repeat(64)}`,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const list=async()=>(await (await GET(request('a'),undefined)).json()).forms;
  const create=(kind:Parameters<typeof buildRequestStarter>[0],active?:boolean)=>{const draft=buildRequestStarter(kind);return {action:'CREATE',artistId:artist,name:draft.name,requestType:kind,definition:{body:draft.body,fields:draft.fields},...(active===undefined?{}:{active})};};
  // Existing callers retain their current active-by-default behavior.
  assert.equal((await POST(request('a',create('HAIR_REQUEST')),undefined)).status,201);
  const legacy=(await local.query('SELECT * FROM request_forms')).rows[0];assert.equal(legacy.active,true);
  const journalBefore=(await local.query('SELECT * FROM drizzle.__drizzle_migrations ORDER BY id')).rows;
  const migration=require('../../../scripts/render-website-request-types-migrate.cjs');
  assert.deepEqual((await migration.check(local)).pending,['0048_website_request_types']);
  await migration.apply(local);await migration.apply(local);
  assert.deepEqual((await local.query('SELECT * FROM request_forms WHERE id=$1',[legacy.id])).rows[0],legacy);
  const journalAfter=(await local.query('SELECT * FROM drizzle.__drizzle_migrations ORDER BY id')).rows;
  assert.deepEqual(journalAfter.slice(0,journalBefore.length),journalBefore);assert.equal(journalAfter.length,journalBefore.length+1);
  assert.equal((await POST(request('b',create('BARBER_REQUEST',false)),undefined)).status,404);
  for(const kind of ['BARBER_REQUEST','MASSAGE_REQUEST','GENERAL_REQUEST'] as const){
   const payload=create(kind,false),created=await POST(request('a',payload),undefined);assert.equal(created.status,201,await created.clone().text());const id=(await created.json()).id;
   const form=(await list()).find((f:{id:string})=>f.id===id);assert.equal(form.active,false);const token=new URL(form.url).searchParams.get('token')!;
   assert.equal((await readPublic(new NextRequest('http://localhost/api/public/request-forms?token='+token))).status,404);
   assert.ok(!(await publicStudioSite('website-test'))!.requests.some(f=>f.id===id));
   const update={action:'UPDATE',formId:id,name:form.name,definition:form.definition,version:form.version,active:true};
   assert.equal((await POST(request('b',update),undefined)).status,404);
   assert.equal((await POST(request('a',update),undefined)).status,200);
   assert.equal((await POST(request('a',update),undefined)).status,409);
   assert.ok((await publicStudioSite('website-test'))!.requests.some(f=>f.id===id));
   assert.equal((await readPublic(new NextRequest('http://localhost/api/public/request-forms?token='+token))).status,200);
   const data=new FormData();data.set('payload',JSON.stringify({token,version:2,idempotencyKey:randomUUID(),answers:{first_name:'Test',last_name:'Client',phone:'3035550123',details:'Synthetic inquiry'}}));
   const sent=await submit(new NextRequest('http://localhost/api/public/request-forms',{method:'POST',headers:{origin:'http://localhost'},body:data}));assert.equal(sent.status,201,await sent.clone().text());
   assert.equal((await local.query('SELECT count(*)::int n FROM request_submissions WHERE form_id=$1 AND request_type=$2',[id,kind])).rows[0].n,1);
  }
  await local.query('UPDATE organizations SET request_forms_enabled=false WHERE id=$1',[org]);
  assert.equal((await POST(request('a',create('GENERAL_REQUEST',false)),undefined)).status,409);
  assert.equal((await local.query("SELECT count(*)::int n FROM messages WHERE sender_type='CLIENT'")).rows[0].n,3);
  assert.equal((await local.query("SELECT count(*)::int n FROM messages WHERE role='assistant'")).rows[0].n,0);
  assert.equal((await local.query('SELECT count(*)::int n FROM appointments')).rows[0].n,0);
  assert.equal((await local.query('SELECT ai_mode FROM artists WHERE id=$1',[artist])).rows[0].ai_mode,'DRAFT');
 }finally{
  await local.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE;DROP SCHEMA IF EXISTS drizzle CASCADE`);await local.end();
  if(oldKey===undefined)delete process.env.COMPLIANCE_ENCRYPTION_KEY;else process.env.COMPLIANCE_ENCRYPTION_KEY=oldKey;
 }
});
