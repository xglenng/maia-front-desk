import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
const socket=process.env.MAIA_CLIENT_FORMS_TEST_SOCKET;
test('client signed forms filter by client identity and enforce artist and tenant scope for list and viewer',{skip:!socket},async t=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[A-Za-z0-9]+$/);
 const local=new Pool({host:socket,port:55449,database:'maia_client_forms_test',user:process.env.USER});
 try{
  assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,`${socket}/data`);
  await local.query(readFileSync('packages/db/staging/schema.sql','utf8'));
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  t.mock.method(globalThis,'fetch',async()=>{throw Error('No provider calls permitted');});
  const org=randomUUID(),other=randomUUID(),owner=randomUUID(),user=randomUUID(),peerUser=randomUUID(),foreignUser=randomUUID(),artist=randomUUID(),peer=randomUUID(),foreignArtist=randomUUID(),client=randomUUID(),second=randomUUID(),foreignClient=randomUUID(),template=randomUUID(),foreignTemplate=randomUUID();
  const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
  await local.query("INSERT INTO organizations(id,name,slug) VALUES($1,'Synthetic','client-forms'),($2,'Foreign','client-forms-other')",[org,other]);
  for(const [id,organizationId,role,cookie] of [[owner,org,'OWNER','a'],[user,org,'ARTIST','b'],[peerUser,org,'ARTIST','c'],[foreignUser,other,'OWNER','d']]){
   await local.query("INSERT INTO users(id,organization_id,name,email,role) VALUES($1,$2,'Synthetic',$3,$4)",[id,organizationId,`${cookie}@example.test`,role]);
   await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[id]);
   await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[digest(cookie.repeat(64)),id]);
  }
  for(const [id,organizationId,userId] of [[artist,org,user],[peer,org,peerUser],[foreignArtist,other,foreignUser]])await local.query("INSERT INTO artists(id,organization_id,user_id,display_name) VALUES($1,$2,$3,'Artist')",[id,organizationId,userId]);
  for(const [id,organizationId] of [[client,org],[second,org],[foreignClient,other]])await local.query("INSERT INTO clients(id,organization_id,first_name) VALUES($1,$2,'Profile name')",[id,organizationId]);
  for(const [id,organizationId] of [[template,org],[foreignTemplate,other]])await local.query("INSERT INTO waiver_templates(id,organization_id,name,body) VALUES($1,$2,'Adult consent','Saved consent text')",[id,organizationId]);
  async function signed(organizationId:string,artistId:string,clientId:string,templateId:string){
   const appointment=randomUUID(),submission=randomUUID();
   await local.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,starts_at,ends_at,status,price_cents) VALUES($1,$2,$3,$4,'2035-01-01T12:00:00Z','2035-01-01T13:30:00Z','CONFIRMED',12500)",[appointment,organizationId,artistId,clientId]);
   await local.query("INSERT INTO waiver_submissions(id,organization_id,appointment_id,client_id,waiver_template_id,signed_name,signature_data,document_hash) VALUES($1,$2,$3,$4,$5,'Different signed name',$6,'synthetic-hash')",[submission,organizationId,appointment,clientId,templateId,JSON.stringify({agreed:true,definition:{body:'Saved consent text'},answers:{},drawnSignature:{strokes:[[{x:0.1,y:0.1},{x:0.8,y:0.8}]]}})]);
   return submission;
  }
  const own=await signed(org,artist,client,template),peerForm=await signed(org,peer,client,template),otherClientForm=await signed(org,artist,second,template),foreign=await signed(other,foreignArtist,foreignClient,foreignTemplate);
  const {GET}=await import('../../../app/api/waiver-archive/route');
  const get=(query:string,cookie='a')=>GET(new NextRequest('http://localhost/api/waiver-archive?'+query,{headers:{cookie:`inkflow_session=${cookie.repeat(64)}`}}),undefined);
  const list=await get(`clientId=${client}`);assert.equal(list.status,200);
  assert.deepEqual(new Set((await list.json()).forms.map((f:{id:string})=>f.id)),new Set([own,peerForm]));
  const assigned=await get(`clientId=${client}`,'b');assert.equal(assigned.status,200);assert.deepEqual((await assigned.json()).forms.map((f:{id:string})=>f.id),[own]);
  const view=await get(`clientId=${client}&id=${own}`,'b');assert.equal(view.status,200);assert.equal((await view.json()).form.signatureData.includes('drawnSignature'),true);
  assert.equal(view.headers.get('Cache-Control'),'no-store');
  for(const [query,cookie] of [[`clientId=${client}&id=${peerForm}`,'b'],[`clientId=${client}&id=${otherClientForm}`,'a'],[`clientId=${client}&id=${foreign}`,'a'],[`clientId=${client}`,'d']])assert.equal((await get(query,cookie)).status,404,query);
  assert.equal((await get('clientId=invalid')).status,400);
  assert.equal((await GET(new NextRequest(`http://localhost/api/waiver-archive?clientId=${client}`),undefined)).status,401);
  const counts=(await local.query('SELECT (SELECT count(*) FROM messages) messages,(SELECT count(*) FROM automation_jobs) jobs')).rows[0];assert.deepEqual(counts,{messages:'0',jobs:'0'});
 }finally{await local.end();}
});
