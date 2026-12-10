import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {db,pool} from '@/packages/db/src';
import {bookingNeedsBirthDate,recordClientBirthDateReply,BIRTH_DATE_REQUEST} from '../booking-birth-date.server';
const socket=process.env.MAIA_BIRTH_DATE_TEST_SOCKET;
test('birth date collection drafts before booking, validates client evidence and preserves tenant isolation and SMS consent',{skip:!socket},async t=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[A-Za-z0-9]+$/);
 const local=new Pool({host:socket,port:55449,database:'maia_forms_test',user:process.env.USER});
 try{
  assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,`${socket}/data`);
  await local.query(readFileSync('packages/db/staging/schema.sql','utf8'));
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));t.mock.method(globalThis,'fetch',async()=>{throw Error('Provider calls forbidden');});
  const org=randomUUID(),other=randomUUID(),artist=randomUUID(),owner=randomUUID(),client=randomUUID(),conversation=randomUUID(),service=randomUUID(),hair=randomUUID(),form=randomUUID(),revisionId=randomUUID();
  await local.query("INSERT INTO organizations(id,name,slug,timezone,consent_forms_enabled) VALUES($1,'Synthetic','birth-test','UTC',true),($2,'Other','birth-other','UTC',true)",[org,other]);
  await local.query("INSERT INTO users(id,organization_id,name,email,role) VALUES($1,$2,'Owner','birth@example.test','OWNER')",[owner,org]);
  await local.query("INSERT INTO artists(id,organization_id,user_id,display_name,ai_mode,receptionist_enabled,appointment_waiver_send_enabled) VALUES($1,$2,$3,'Artist','DRAFT',true,true)",[artist,org,owner]);
  await local.query("INSERT INTO clients(id,organization_id,first_name,sms_opt_in,sms_consent_status) VALUES($1,$2,'Synthetic',false,'UNKNOWN')",[client,org]);
  await local.query("INSERT INTO conversations(id,organization_id,artist_id,client_id,channel,status,ai_enabled,inbound_version) VALUES($1,$2,$3,$4,'SMS','OPEN',true,1)",[conversation,org,artist,client]);
  await local.query("INSERT INTO services(id,organization_id,artist_id,name,service_type,duration_minutes,pricing_type,base_price_cents) VALUES($1,$2,$3,'Tattoo','TATTOO',90,'FLAT',12500),($4,$2,$3,'Hair','HAIR',30,'FLAT',2500)",[service,org,artist,hair]);
  await local.query("INSERT INTO external_waiver_forms(id,organization_id,artist_id,provider,name,form_url,audience,active,metadata) VALUES($1,$2,$3,'MAIA','Adult tattoo','/waiver','ADULT',true,$4)",[form,org,artist,JSON.stringify({serviceTypeScope:'TATTOO'})]);
  const ctx={organizationId:org,artistId:artist,clientId:client,conversationId:conversation,channel:'SMS'};
  assert.equal(await bookingNeedsBirthDate(db,ctx,service),true);assert.equal(await bookingNeedsBirthDate(db,ctx,hair),false);
  await local.query("UPDATE external_waiver_forms SET audience='ANY' WHERE id=$1",[form]);assert.equal(await bookingNeedsBirthDate(db,ctx,service),false);
  await local.query("UPDATE external_waiver_forms SET audience='ADULT' WHERE id=$1",[form]);
  await assert.rejects(bookingNeedsBirthDate(db,{...ctx,organizationId:other},service));
  let n=0;async function push(sender:string,role:string,content:string,metadata:unknown={}){const id=randomUUID();await local.query('INSERT INTO messages(id,conversation_id,sender_type,role,content,metadata,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,conversation,sender,role,content,JSON.stringify(metadata),new Date(Date.UTC(2034,0,1,0,0,++n))]);return id;}
  const quote={revisionId,serviceId:service,priceCents:12500,durationMinutes:90};
  await local.query("INSERT INTO conversation_events(organization_id,conversation_id,action,details) VALUES($1,$2,'QUOTE_APPROVED',$3)",[org,conversation,JSON.stringify(quote)]);
  await push('ARTIST','assistant','Estimate',{estimate:quote,status:'sent'});let source=await push('CLIENT','user','I accept the estimate');
  const {runMaiaAgent}=await import('@/packages/ai/src/agent.server');
  const drafted=await runMaiaAgent(ctx,{message:'I accept the estimate',draftOnly:true,manualDraft:true,messageAlreadyStored:true});
  assert.ok('draft' in drafted&&drafted.draft);assert.ok('reply' in drafted&&drafted.reply===BIRTH_DATE_REQUEST);
  assert.equal((await local.query('SELECT count(*)::int n FROM messages')).rows[0].n,2);
  const {approveDraftBooking}=await import('@/packages/inbox/booking-approval.server');
  await assert.rejects(approveDraftBooking(ctx,{id:owner,role:'OWNER'},{revisionId,sourceMessageId:source,localStart:'2035-01-09T12:00',clientAccepted:true}),/date of birth/);
  assert.equal((await local.query('SELECT count(*)::int n FROM appointments')).rows[0].n,0);
  await push('CLIENT','user','1990-04-05');assert.equal(await recordClientBirthDateReply(ctx),false,'An unsent draft is not a sent question');
  await push('AI','assistant',BIRTH_DATE_REQUEST,{status:'generated'});await push('CLIENT','user','1990-04-05');assert.equal(await recordClientBirthDateReply(ctx),false);
  for(const answer of ['1990-02-30','04/05/1990','I am 30']){await push('ARTIST','assistant',BIRTH_DATE_REQUEST,{status:'sent'});await push('CLIENT','user',answer);assert.equal(await recordClientBirthDateReply(ctx),false);}
  await push('ARTIST','assistant',BIRTH_DATE_REQUEST,{status:'sent'});source=await push('CLIENT','user','1990-04-05');
  assert.equal(await recordClientBirthDateReply({...ctx,organizationId:other}),false);
  await runMaiaAgent(ctx,{message:'1990-04-05',draftOnly:true,manualDraft:true,messageAlreadyStored:true,availabilityOnly:true});
  assert.equal((await local.query('SELECT date_of_birth FROM clients WHERE id=$1',[client])).rows[0].date_of_birth,null,'Availability-only drafting does not capture client details');
  const acknowledged=await runMaiaAgent(ctx,{message:'1990-04-05',draftOnly:true,manualDraft:true,messageAlreadyStored:true});assert.ok('draft' in acknowledged&&acknowledged.draft);assert.ok('reply' in acknowledged&&!acknowledged.reply.includes('1990-04-05'));
  assert.equal(await bookingNeedsBirthDate(db,ctx,service),false);
  assert.deepEqual((await local.query('SELECT date_of_birth::text,sms_opt_in,sms_consent_status FROM clients WHERE id=$1',[client])).rows[0],{date_of_birth:'1990-04-05',sms_opt_in:false,sms_consent_status:'UNKNOWN'});
  await push('ARTIST','assistant',BIRTH_DATE_REQUEST,{status:'sent'});source=await push('CLIENT','user','2000-01-01');assert.equal(await recordClientBirthDateReply(ctx),false,'Never overwrite an existing birth date');
  for(let day=0;day<7;day++)await local.query('INSERT INTO availability_rules(organization_id,artist_id,day_of_week,start_minute,end_minute,active) VALUES($1,$2,$3,0,1440,true)',[org,artist,day]);
  const approved=await approveDraftBooking(ctx,{id:owner,role:'OWNER'},{revisionId,sourceMessageId:source,localStart:'2035-01-09T12:00',clientAccepted:true,scheduleAutomations:false});
  assert.equal(approved.appointment.status,'CONFIRMED');
  const events=(await local.query("SELECT details FROM conversation_events WHERE action='CLIENT_BIRTH_DATE_RECORDED'")).rows;assert.equal(events.length,1);assert.equal(JSON.stringify(events).includes('1990'),false);
  assert.equal((await local.query('SELECT count(*)::int n FROM messages WHERE external_message_id IS NOT NULL')).rows[0].n,0);assert.equal((await local.query('SELECT count(*)::int n FROM automation_jobs')).rows[0].n,0);assert.equal((await local.query('SELECT ai_mode FROM artists WHERE id=$1',[artist])).rows[0].ai_mode,'DRAFT');
 }finally{await local.end();}
});
