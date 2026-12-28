import test from 'node:test';
import assert from 'node:assert/strict';
import {NextRequest} from 'next/server';
import {pool} from '../../db/src';
import {GET,DELETE} from '../../../app/api/auth/session/route';

test('session returns the authenticated user sign-in email independently of studio contact details',async t=>{
  const token='a'.repeat(64);
  const studio='11111111-1111-4111-8111-111111111111';
  t.mock.method(pool,'query',async (sql:string,params?:unknown[])=>{
    assert.match(sql,/FROM auth_sessions/);
    assert.equal(params?.length,1);
    return {rows:[{id:'user',organization_id:studio,role:'ARTIST',name:'Artist',email:'personal@example.test'}],rowCount:1};
  });
  const response=await GET(new NextRequest('http://localhost/api/auth/session?organizationId=22222222-2222-4222-8222-222222222222',{headers:{cookie:`inkflow_session=${token}`}}));
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.user.email,'personal@example.test');
  assert.equal(body.user.organization_id,studio);
  assert.equal(response.headers.get('cache-control'),'no-store');
});

test('session does not read studio data without authentication',async t=>{
  t.mock.method(pool,'query',async()=>{throw Error('Database should not be queried');});
  const response=await GET(new NextRequest('http://localhost/api/auth/session'));
  assert.equal(response.status,401);
  assert.deepEqual(await response.json(),{user:null});
});

 test('sign out removes only the current session and rejects cross-origin requests',async t=>{
 let deletes=0;
 t.mock.method(pool,'query',async(sql:string,params:unknown[])=>{deletes++;assert.equal(sql,'DELETE FROM auth_sessions WHERE token_hash=$1');assert.equal(params.length,1);assert.notEqual(params[0],'a'.repeat(64));return {rows:[]};});
 const request=(origin:string)=>new NextRequest('http://localhost/api/auth/session',{method:'DELETE',headers:{origin,cookie:'inkflow_session='+('a'.repeat(64))}});
 assert.equal((await DELETE(request('https://other.example'))).status,403);assert.equal(deletes,0);
 const response=await DELETE(request('http://localhost'));assert.equal(response.status,200);assert.equal(deletes,1);assert.match(response.headers.get('set-cookie')||'',/Max-Age=0/i);
 });
