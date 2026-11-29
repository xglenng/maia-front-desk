import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
import {GET} from '@/app/api/usage/route';
const container=process.env.MAIA_PLATFORM_TEST_CONTAINER;
test('platform artist metrics and normal tenant isolation run against real PostgreSQL',{skip:!container},async t=>{
 assert.match(container!,/^[a-f0-9]{64}$/);assert.equal(execFileSync('docker',['inspect','--format','{{index .Config.Labels "maia-purpose"}}',container!],{encoding:'utf8'}).trim(),'platform-dashboard-integration');
 const mapping=execFileSync('docker',['port',container!,'5432/tcp'],{encoding:'utf8'}).trim();assert.match(mapping,/^127\.0\.0\.1:\d+$/);
 const local=new Pool({host:'127.0.0.1',port:Number(mapping.split(':')[1]),user:'postgres',password:'synthetic-local-only',database:'maia_platform_test'});
 const prior=process.env.PLATFORM_ADMIN_USER_IDS;const own=randomUUID(),foreign=randomUUID(),artist=randomUUID(),peer=randomUUID(),userId=randomUUID(),otherUser=randomUUID(),c1=randomUUID(),c2=randomUUID();
 let user={id:userId,organization_id:own,role:'OWNER'};
 try{
 await local.query(`CREATE TABLE organizations(id uuid PRIMARY KEY,name text); CREATE TABLE artists(id uuid PRIMARY KEY,organization_id uuid,user_id uuid,display_name text); CREATE TABLE conversations(id uuid PRIMARY KEY,organization_id uuid,artist_id uuid,channel text); CREATE TABLE agent_runs(conversation_id uuid,model text,input_tokens integer,output_tokens integer,created_at timestamptz); CREATE TABLE messages(conversation_id uuid,content text,metadata jsonb,role text,created_at timestamptz);`);
 await local.query("INSERT INTO organizations VALUES($1,'Own studio'),($2,'Other studio')",[own,foreign]);
 await local.query("INSERT INTO artists VALUES($1,$2,$3,'Own artist'),($4,$5,$6,'Other artist')",[artist,own,userId,peer,foreign,otherUser]);
 await local.query("INSERT INTO conversations VALUES($1,$2,$3,'SMS'),($4,$5,$6,'SMS')",[c1,own,artist,c2,foreign,peer]);
 await local.query("INSERT INTO agent_runs VALUES($1,'synthetic',100,50,'2026-11-12'),($2,'synthetic',200,60,'2026-11-12'),($1,'synthetic',999,999,'2026-12-01')",[c1,c2]);
 await local.query("INSERT INTO messages VALUES($1,$2,'{\"status\":\"delivered\"}','assistant','2026-11-12'),($1,'failed','{\"status\":\"failed\"}','assistant','2026-11-12'),($3,'Other message','{}','user','2026-11-12')",[c1,'x'.repeat(161),c2]);
 t.mock.method(pool,'query',async(sql:string,args:unknown[])=>sql.includes('FROM auth_sessions')?{rows:[user]}:local.query(sql,args));
 process.env.PLATFORM_ADMIN_USER_IDS='';
 const request=(scope:string)=>new NextRequest('http://localhost/api/usage?month=2026-11&scope='+scope,{headers:{cookie:'inkflow_session='+('a'.repeat(64))}});
 assert.equal((await GET(request('platform'))).status,403);
 const ownRows=(await (await GET(request('studio'))).json()).artists;assert.equal(ownRows.length,1);assert.equal(ownRows[0].organization_id,own);assert.equal(ownRows[0].aiRuns,1);assert.equal(ownRows[0].inputTokens,100);assert.equal(ownRows[0].smsMessages,1);assert.equal(ownRows[0].estimatedSmsSegments,2);
 process.env.PLATFORM_ADMIN_USER_IDS=userId;
 const all=(await (await GET(request('platform'))).json()).artists;assert.equal(all.length,2);assert.deepEqual(new Set(all.map((row:any)=>row.organization_id)),new Set([own,foreign]));
 user={...user,id:otherUser,role:'OWNER',organization_id:foreign};assert.equal((await GET(request('platform'))).status,403);
 }finally{if(prior===undefined)delete process.env.PLATFORM_ADMIN_USER_IDS;else process.env.PLATFORM_ADMIN_USER_IDS=prior;await local.end();}
});
