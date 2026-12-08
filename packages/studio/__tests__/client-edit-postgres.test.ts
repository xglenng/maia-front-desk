import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
import {editClientInput} from '../client-edit-input';

test('client input normalizes contacts and rejects consent/ownership edits',()=>{
 const input={firstName:' Pat ',lastName:' Client ',phone:'8015550123',email:'PAT@example.test',notes:' note ',updatedAt:new Date().toISOString()};
 assert.equal(editClientInput.parse(input).phone,'+18015550123');
 assert.equal(editClientInput.parse(input).email,'pat@example.test');
 assert.equal(editClientInput.safeParse({...input,smsOptIn:true}).success,false);
 assert.equal(editClientInput.safeParse({...input,organizationId:randomUUID()}).success,false);
 assert.equal(editClientInput.safeParse({...input,phone:'bad'}).success,false);
 assert.equal(editClientInput.parse({...input,phone:'',email:''}).phone,undefined);
});
const container=process.env.MAIA_CLIENT_EDIT_TEST_CONTAINER;
test('client editor enforces scope, preserves history and resets only new-number consent',{skip:!container},async t=>{
 assert.match(container!,/^[a-f0-9]{64}$/);
 assert.equal(execFileSync('docker',['inspect','--format','{{index .Config.Labels "maia-purpose"}}',container!],{encoding:'utf8'}).trim(),'client-edit-integration');
 const mapping=execFileSync('docker',['port',container!,'5432/tcp'],{encoding:'utf8'}).trim();assert.match(mapping,/^127\.0\.0\.1:\d+$/);
 const local=new Pool({host:'127.0.0.1',port:Number(mapping.split(':')[1]),user:'postgres',password:'client-edit-test',database:'postgres'});
 try{
 await local.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
 await local.query(readFileSync('packages/db/staging/schema.sql','utf8'));
 t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
 t.mock.method(globalThis,'fetch',async()=>{throw Error('No external requests permitted');});
 const org=randomUUID(),other=randomUUID(),owner=randomUUID(),staff=randomUUID(),foreign=randomUUID(),artist=randomUUID(),client=randomUUID(),unrelated=randomUUID();
 await local.query("INSERT INTO organizations(id,name,slug) VALUES($1,'Synthetic','edit-test'),($2,'Other','edit-other')",[org,other]);
 for(const [id,tenant,role,key] of [[owner,org,'OWNER','a'],[staff,org,'ARTIST','b'],[foreign,other,'OWNER','c']]){
 await local.query('INSERT INTO users(id,organization_id,name,email,role) VALUES($1,$2,$3,$4,$5)',[id,tenant,'Test',`${key}@example.test`,role]);
 await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[id]);
 await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(key.repeat(64)).digest('hex'),id]);}
 await local.query("INSERT INTO artists(id,organization_id,user_id,display_name) VALUES($1,$2,$3,'Test')",[artist,org,staff]);
 await local.query("INSERT INTO clients(id,organization_id,first_name,last_name,phone,sms_opt_in,sms_consent_status,sms_consent_captured_at,notes) VALUES($1,$2,'Original','Name','+18015550123',true,'OPTED_IN',now(),'Old note'),($3,$2,'Other','Client','+18015550124',false,'NOT_REQUESTED',NULL,NULL)",[client,org,unrelated]);
 await local.query('INSERT INTO artist_clients(organization_id,artist_id,client_id) VALUES($1,$2,$3)',[org,artist,client]);
 const conv=randomUUID();await local.query("INSERT INTO conversations(id,organization_id,artist_id,client_id,channel,status) VALUES($1,$2,$3,$4,'SMS','HUMAN_TAKEOVER')",[conv,org,artist,client]);
 await local.query("INSERT INTO messages(conversation_id,sender_type,role,content) VALUES($1,'CLIENT','user','Historical message')",[conv]);
 const routes=await import('../../../app/api/clients/[id]/route');
 const GET=(request:NextRequest)=>routes.GET(request,undefined);
 const PATCH=(request:NextRequest)=>routes.PATCH(request,undefined);
 const req=(id:string,key:string,method='GET',body?:unknown)=>new NextRequest(`https://app.example/api/clients/${id}`,{method,headers:{cookie:`inkflow_session=${key.repeat(64)}`,origin:'https://app.example','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await GET(req(client,'z'))).status,401);
 assert.equal((await GET(req(client,'c'))).status,404);
 assert.equal((await GET(req(unrelated,'b'))).status,404);
 const original=(await (await GET(req(client,'b'))).json()).client;
 const body={firstName:'Updated',lastName:'Name',phone:original.phone,email:'new@example.test',notes:'Updated note',updatedAt:original.updatedAt};
 assert.equal((await PATCH(new NextRequest(`https://app.example/api/clients/${client}`,{method:'PATCH',headers:{cookie:`inkflow_session=${'a'.repeat(64)}`,origin:'https://evil.example','content-type':'application/json'},body:JSON.stringify(body)}))).status,403);
 assert.equal((await PATCH(req(client,'b','PATCH',{...body,smsOptIn:true}))).status,400);
 assert.equal((await PATCH(req(client,'b','PATCH',body))).status,200);
 let row=(await local.query('SELECT * FROM clients WHERE id=$1',[client])).rows[0];assert.equal(row.sms_opt_in,true);assert.equal(row.sms_consent_status,'OPTED_IN');assert.equal(row.notes,'Updated note');
 assert.equal((await PATCH(req(client,'b','PATCH',body))).status,409);
 const current=(await (await GET(req(client,'a'))).json()).client;
 assert.equal((await PATCH(req(client,'a','PATCH',{...body,updatedAt:current.updatedAt,phone:'+18015550124'}))).status,409);
 assert.equal((await PATCH(req(client,'c','PATCH',{...body,updatedAt:current.updatedAt}))).status,404);
 assert.equal((await PATCH(req(client,'a','PATCH',{...body,updatedAt:current.updatedAt,phone:'+18015550125'}))).status,200);
 row=(await local.query('SELECT * FROM clients WHERE id=$1',[client])).rows[0];assert.equal(row.sms_opt_in,false);assert.equal(row.sms_consent_status,'NOT_REQUESTED');assert.equal(row.sms_consent_captured_at,null);
 assert.equal((await local.query('SELECT client_id FROM conversations WHERE id=$1',[conv])).rows[0].client_id,client);
 assert.equal((await local.query('SELECT content FROM messages WHERE conversation_id=$1',[conv])).rows[0].content,'Historical message');
 }finally{await local.end();}
});
