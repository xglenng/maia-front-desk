import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
const container=process.env.MAIA_BOOKABLE_HOURS_TEST_CONTAINER;
test('setup hours load and save through tenant-scoped calendar routes without booking or messaging',{skip:!container},async t=>{
 assert.match(container!,/^[a-f0-9]{64}$/);
 assert.equal(execFileSync('docker',['inspect','--format','{{index .Config.Labels "maia-purpose"}}',container!],{encoding:'utf8'}).trim(),'bookable-hours-preview');
 const port=execFileSync('docker',['port',container!,'5432/tcp'],{encoding:'utf8'}).trim();assert.match(port,/^127\.0\.0\.1:\d+$/);
 const schema='hours_'+randomUUID().replaceAll('-','');
 const local=new Pool({host:'127.0.0.1',port:Number(port.split(':')[1]),user:process.env.USER,database:'maia_forms_test',options:`-c search_path=${schema}`,max:5});
 try{
  await local.query(`CREATE SCHEMA ${schema}`);await local.query(readFileSync('packages/db/staging/schema.sql','utf8').replaceAll('"public".',`"${schema}".`));
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  t.mock.method(globalThis,'fetch',async()=>{throw Error('External delivery forbidden');});
  const org=randomUUID(),foreign=randomUUID(),owner=randomUUID(),otherOwner=randomUUID(),artist=randomUUID(),otherArtist=randomUUID();
  for(const [tenant,user,provider,cookie] of [[org,owner,artist,'a'],[foreign,otherOwner,otherArtist,'b']]){
   await local.query("INSERT INTO organizations(id,name,slug,timezone) VALUES($1,'Synthetic hours',$2,'America/Denver')",[tenant,tenant]);
   await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,$3,'Owner','OWNER')",[user,tenant,`${cookie}@example.test`]);
   await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[user]);
   await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(cookie.repeat(64)).digest('hex'),user]);
   await local.query("INSERT INTO artists(id,organization_id,user_id,display_name,ai_mode) VALUES($1,$2,$3,'Synthetic provider','DRAFT')",[provider,tenant,user]);
  }
  const {GET,PUT}=await import('@/app/api/calendar/route');
  const req=(cookie:string,provider=artist,tenant=org,hours?:unknown)=>new NextRequest(`http://localhost/api/calendar?organizationId=${tenant}&artistId=${provider}&date=2026-12-24`,{method:hours?'PUT':'GET',headers:{origin:'http://localhost',cookie:`inkflow_session=${cookie.repeat(64)}`,'content-type':'application/json'},...(hours?{body:JSON.stringify({organizationId:tenant,artistId:provider,hours})}:{})});
  const initial=await GET(req('a'),undefined);assert.equal(initial.status,200);assert.deepEqual((await initial.json()).hours,[]);
  const hours=[{dayOfWeek:3,startMinute:720,endMinute:1080},{dayOfWeek:5,startMinute:600,endMinute:900}];
  assert.equal((await PUT(req('a',artist,org,hours),undefined)).status,200);
  const saved=await (await GET(req('a'),undefined)).json();assert.equal(saved.timezone,'America/Denver');assert.deepEqual(saved.hours.map(({dayOfWeek,startMinute,endMinute}:typeof hours[number])=>({dayOfWeek,startMinute,endMinute})),hours);
  assert.equal((await PUT(req('a',artist,org,[hours[0],hours[0]]),undefined)).status,400);
  assert.equal((await GET(req('b',artist,org),undefined)).status,403);
  assert.equal((await PUT(req('b',artist,org,[]),undefined)).status,403);
  assert.equal((await PUT(req('a',otherArtist,org,[]),undefined)).status,404);
  assert.equal((await local.query('SELECT count(*)::int n FROM availability_rules WHERE organization_id=$1',[org])).rows[0].n,2);
  assert.equal((await local.query('SELECT count(*)::int n FROM availability_rules WHERE organization_id=$1',[foreign])).rows[0].n,0);
  assert.equal((await local.query('SELECT count(*)::int n FROM appointments')).rows[0].n,0);assert.equal((await local.query('SELECT count(*)::int n FROM messages')).rows[0].n,0);
  assert.equal((await local.query("SELECT bool_and(ai_mode='DRAFT') draft FROM artists")).rows[0].draft,true);
 }finally{await local.query(`DROP SCHEMA ${schema} CASCADE`);await local.end();}
});
