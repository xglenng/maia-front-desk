import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
import {buildConsentStarter} from '../consent-starters';
const socket=process.env.MAIA_CONSENT_PREFILL_TEST_SOCKET;
test('consent GET scopes saved details to the assigned appointment and never signs or queues messages',{skip:!socket},async t=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[A-Za-z0-9]+$/);
 const local=new Pool({host:socket,port:55449,database:'maia_prefill_test',user:process.env.USER});
 try{
  assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,`${socket}/data`);
  await local.query(readFileSync('packages/db/staging/schema.sql','utf8'));
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  t.mock.method(globalThis,'fetch',async()=>{throw Error('No provider calls permitted');});
  const org=randomUUID(),other=randomUUID(),artist=randomUUID(),client=randomUUID(),foreignClient=randomUUID(),appointment=randomUUID(),form=randomUUID(),template=randomUUID(),assignment=randomUUID();
  const token='a'.repeat(48),digest=(value:string)=>createHash('sha256').update(value).digest('hex');
  await local.query("INSERT INTO organizations(id,name,slug,timezone) VALUES($1,'Synthetic','prefill-studio','America/Denver'),($2,'Other','prefill-other','UTC')",[org,other]);
  await local.query("INSERT INTO artists(id,organization_id,display_name) VALUES($1,$2,'Val')",[artist,org]);
  await local.query("INSERT INTO clients(id,organization_id,first_name,last_name,email,phone,date_of_birth,notes) VALUES($1,$2,'Alex','Sample','alex@example.test','+15555550123','1990-01-02','PRIVATE_NOTES_NOT_FOR_PUBLIC_LINK'),($3,$4,'Foreign','Client','private@example.test',null,null,null)",[client,org,foreignClient,other]);
  await local.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,starts_at,ends_at,status,price_cents) VALUES($1,$2,$3,$4,'2035-12-09T19:00:00Z','2035-12-09T20:30:00Z','CONFIRMED',12500)",[appointment,org,artist,client]);
  const definition=buildConsentStarter('TATTOO','Synthetic','Val').definition;
  await local.query("INSERT INTO waiver_templates(id,organization_id,name,body) VALUES($1,$2,'Adult tattoo',$3)",[template,org,definition.body]);
  await local.query("INSERT INTO external_waiver_forms(id,organization_id,artist_id,provider,name,form_url,audience,metadata) VALUES($1,$2,$3,'MAIA','Adult tattoo','/waiver','ADULT',$4)",[form,org,artist,JSON.stringify({templateId:template,definition})]);
  await local.query("INSERT INTO external_waiver_assignments(id,organization_id,waiver_form_id,appointment_id,client_id,tracking_token_hash) VALUES($1,$2,$3,$4,$5,$6)",[assignment,org,form,appointment,client,digest(token)]);
  const {GET}=await import('../../../app/api/public/waivers/native/route');
  const get=(value=token)=>GET(new NextRequest('http://localhost/api/public/waivers/native?token='+value));
  const response=await get();assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
  const result=await response.json();assert.equal(result.prefill.answers.client_name,'Alex Sample');assert.equal(result.prefill.answers.appointment_date,'2035-12-09');assert.match(result.prefill.appointment.displayTime,/12:00 PM MST.*1:30 PM MST/);
  assert.equal(result.prefill.answers.date_of_birth,'1990-01-02');assert.equal(result.prefill.answers.adult,undefined);
  assert.equal(JSON.stringify(result).includes('PRIVATE_NOTES'),false);assert.equal(JSON.stringify(result).includes('private@example.test'),false);
  assert.equal((await get('b'.repeat(48))).status,404);
  // An inconsistent legacy assignment must never expose the wrong client's profile.
  await assert.rejects(local.query('UPDATE external_waiver_assignments SET client_id=$2 WHERE id=$1',[assignment,foreignClient]), /foreign key constraint/);
  const mismatchedClient=randomUUID();
  await local.query("INSERT INTO clients(id,organization_id,first_name) VALUES($1,$2,'Unrelated client')",[mismatchedClient,org]);
  await local.query('UPDATE external_waiver_assignments SET client_id=$2 WHERE id=$1',[assignment,mismatchedClient]);
  assert.equal((await (await get()).json()).prefill.answers.client_name,undefined);
  await local.query('UPDATE external_waiver_assignments SET client_id=$2,status=$3 WHERE id=$1',[assignment,client,'VOID']);
  assert.equal((await get()).status,404);
  const counts=(await local.query('SELECT (SELECT count(*) FROM waiver_submissions) signed,(SELECT count(*) FROM automation_jobs) jobs,(SELECT count(*) FROM messages) messages')).rows[0];
  assert.deepEqual(counts,{signed:'0',jobs:'0',messages:'0'});
 }finally{await local.end();}
});
