import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHmac,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
import {encryptComplianceSecret} from '@/packages/compliance/secrets';
import {POST} from '@/app/api/payments/square/webhook/route';
const container=process.env.MAIA_SQUARE_AUDIT_TEST_CONTAINER;
test('Square webhook binds authoritative payments and preserves tenant and settlement state',{skip:!container},async t=>{
 assert.match(container!,/^[a-f0-9]{64}$/);assert.equal(execFileSync('docker',['inspect','--format','{{index .Config.Labels "maia-purpose"}}',container!],{encoding:'utf8'}).trim(),'square-audit-integration');
 const mapping=execFileSync('docker',['port',container!,'5432/tcp'],{encoding:'utf8'}).trim();assert.match(mapping,/^127\.0\.0\.1:\d+$/);
 const config={host:'127.0.0.1',port:Number(mapping.split(':')[1]),user:'postgres',password:'synthetic-local-only'};
 const database='square_webhook_'+randomUUID().replaceAll('-','');const admin=new Pool({...config,database:'postgres'});await admin.query(`CREATE DATABASE ${database}`);const local=new Pool({...config,database});
 const vars=['SQUARE_ENVIRONMENT','SQUARE_APPLICATION_ID','MAIA_SQUARE_PAYMENTS_SANDBOX_ENABLED','COMPLIANCE_ENCRYPTION_KEY','SQUARE_WEBHOOK_NOTIFICATION_URL','SQUARE_WEBHOOK_SIGNATURE_KEY','NEXT_PUBLIC_APP_URL','MAIA_INVOICE_PUBLIC_URL'];const previous=vars.map(k=>process.env[k]);
 Object.assign(process.env,{SQUARE_ENVIRONMENT:'sandbox',SQUARE_APPLICATION_ID:'sandbox-synthetic',MAIA_SQUARE_PAYMENTS_SANDBOX_ENABLED:'true',COMPLIANCE_ENCRYPTION_KEY:randomBytes(32).toString('base64'),SQUARE_WEBHOOK_NOTIFICATION_URL:'https://sandbox.example/api/payments/square/webhook',SQUARE_WEBHOOK_SIGNATURE_KEY:'synthetic',NEXT_PUBLIC_APP_URL:'https://sandbox.example',MAIA_INVOICE_PUBLIC_URL:'https://sandbox.example'});
 try{
 const migrationClient=await local.connect();
 try{
  await migrationClient.query("CREATE SCHEMA migration_check; SET search_path TO migration_check; CREATE TABLE payments(id integer,provider text,provider_checkout_session_id text); CREATE TABLE scheduling_connections(id integer); INSERT INTO payments(id,provider) VALUES(1,'square'); INSERT INTO scheduling_connections VALUES(1)");
  await migrationClient.query(readFileSync('packages/db/drizzle/0041_square_payment_binding.sql','utf8'));
  assert.equal((await migrationClient.query('SELECT square_merchant_id FROM payments')).rows[0].square_merchant_id,null);
  assert.equal((await migrationClient.query('SELECT square_payments_authorized FROM scheduling_connections')).rows[0].square_payments_authorized,false);
  await assert.rejects(migrationClient.query("INSERT INTO payments(provider,square_merchant_id,square_location_id) VALUES('square','merchant','location')"),e=>(e as any).code==='23514');
 }finally{await migrationClient.query('SET search_path TO public; DROP SCHEMA migration_check CASCADE');migrationClient.release();}
 await local.query(readFileSync('packages/db/staging/schema.sql','utf8'));
 t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
 const org=randomUUID(),foreign=randomUUID(),artist=randomUUID(),client=randomUUID(),appointment=randomUUID(),ledger=randomUUID();
 await local.query("INSERT INTO organizations(id,name,slug) VALUES($1,'Synthetic','synthetic'),($2,'Other','other')",[org,foreign]);
 await local.query("INSERT INTO artists(id,organization_id,display_name) VALUES($1,$2,'Synthetic')",[artist,org]);
 await local.query("INSERT INTO clients(id,organization_id,first_name) VALUES($1,$2,'Synthetic')",[client,org]);
 await local.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,starts_at,ends_at,status,deposit_cents,payment_provider,scheduling_provider) VALUES($1,$2,$3,$4,'2030-01-01','2030-01-02','CANCELLED',3000,'SQUARE','INTERNAL')",[appointment,org,artist,client]);
 await local.query("INSERT INTO scheduling_connections(organization_id,artist_id,provider,external_account_id,access_token_encrypted,status,location_id,square_payments_authorized,square_environment) VALUES($1,$2,'SQUARE','merchant',$3,'CONNECTED','location',true,'sandbox')",[org,artist,encryptComplianceSecret('synthetic-token')]);
 await local.query("INSERT INTO payments(id,organization_id,appointment_id,provider,provider_checkout_session_id,amount_cents,status,square_merchant_id,square_location_id,square_environment) VALUES($1,$2,$3,'square','order',3000,'PENDING','merchant','location','sandbox')",[ledger,org,appointment]);
 await assert.rejects(local.query("INSERT INTO payments(organization_id,appointment_id,provider,provider_checkout_session_id,amount_cents,square_merchant_id,square_location_id,square_environment) VALUES($1,$2,'square','order',3000,'merchant','location','sandbox')",[org,appointment]),e=>(e as any).code==='23505');
 let remote:any={id:'payment',order_id:'order',location_id:'location',status:'COMPLETED',amount_money:{amount:3000,currency:'USD'}},fail=false,reads=0,links=0;
 t.mock.method(globalThis,'fetch',async(input:any)=>{assert.equal(new URL(String(input)).origin,'https://connect.squareupsandbox.com');if(fail)throw Error('Synthetic outage');if(String(input).endsWith('/v2/online-checkout/payment-links')){links++;return new Response(JSON.stringify({payment_link:{id:'new-link',order_id:'new-order',url:'https://sandbox.square.link/u/synthetic'}}));}if(String(input).endsWith('/oauth2/token/status'))return new Response(JSON.stringify({merchant_id:'merchant',scopes:['ORDERS_READ','ORDERS_WRITE','PAYMENTS_READ','PAYMENTS_WRITE']}));assert.ok(String(input).endsWith('/v2/payments/payment'));reads++;return new Response(JSON.stringify({payment:remote}));});
 const deliver=async(merchant='merchant',claimedStatus='COMPLETED')=>{const body=JSON.stringify({type:'payment.updated',merchant_id:merchant,event_id:'synthetic-event',data:{object:{payment:{id:'payment',order_id:'order',status:claimedStatus}}}});const signature=createHmac('sha256','synthetic').update(process.env.SQUARE_WEBHOOK_NOTIFICATION_URL!+body).digest('base64');return POST(new NextRequest('http://localhost/api/payments/square/webhook',{method:'POST',headers:{'x-square-hmacsha256-signature':signature},body}));};
 const status=async()=>(await local.query('SELECT status,provider_payment_intent_id FROM payments WHERE id=$1',[ledger])).rows[0];
 assert.equal((await deliver('foreign-merchant')).status,409);assert.equal(reads,0);
 for(const changes of [{location_id:'foreign-location'},{order_id:'foreign-order'},{amount_money:{amount:100,currency:'USD'}},{amount_money:{amount:3000,currency:'CAD'}},{refunded_money:{amount:100}}]){const original=remote;remote={...remote,...changes};assert.equal((await deliver()).status,409);assert.equal((await status()).status,'PENDING');remote=original;}
 fail=true;assert.equal((await deliver()).status,503);assert.equal((await status()).status,'PENDING');fail=false;
 // The notification claims completion, but authoritative Square status controls changes.
 remote.status='PENDING';assert.equal((await deliver()).status,200);assert.equal((await status()).status,'PENDING');remote.status='COMPLETED';
 const [one,two]=await Promise.all([deliver(),deliver()]);assert.ok([200,503].includes(one.status)&&[200,503].includes(two.status));assert.ok(one.status===200||two.status===200);
 assert.equal((await status()).status,'PAID');assert.equal((await status()).provider_payment_intent_id,'payment');
 assert.deepEqual((await local.query('SELECT status,deposit_status FROM appointments WHERE id=$1',[appointment])).rows[0],{status:'CANCELLED',deposit_status:'PAID'});
 const before=(await local.query('SELECT updated_at FROM payments WHERE id=$1',[ledger])).rows[0].updated_at;
 assert.equal((await deliver()).status,200);assert.deepEqual((await local.query('SELECT updated_at FROM payments WHERE id=$1',[ledger])).rows[0].updated_at,before);
 remote.status='FAILED';assert.equal((await deliver('merchant','FAILED')).status,200);assert.equal((await status()).status,'PAID');
 await local.query("UPDATE payments SET status='REFUNDED' WHERE id=$1",[ledger]);remote.status='COMPLETED';assert.equal((await deliver()).status,200);assert.equal((await status()).status,'REFUNDED');
 await local.query('UPDATE scheduling_connections SET organization_id=$1 WHERE artist_id=$2',[foreign,artist]).then(()=>assert.fail('Foreign tenant connection accepted'),e=>assert.equal(e.code,'23503'));
 // A valid completed payment still confirms an active reserved appointment once.
 await local.query("UPDATE payments SET status='PENDING' WHERE id=$1",[ledger]);
 await local.query("UPDATE appointments SET status='PAYMENT_PENDING',provider_booking_id='synthetic-booking' WHERE id=$1",[appointment]);
 assert.equal((await deliver()).status,200);assert.equal((await status()).status,'PAID');
 assert.equal((await local.query('SELECT status FROM appointments WHERE id=$1',[appointment])).rows[0].status,'CONFIRMED');
 assert.equal((await deliver()).status,200);
 await t.test('paid tattoo deposit queues consent two hours before; other services skip adult tattoo consent without messages',async t=>{
  const {selectWaiverForm}=await import('@/packages/waivers/selection');
  const service=randomUUID();
  await local.query('UPDATE organizations SET consent_forms_enabled=true WHERE id=$1',[org]);
  await local.query("UPDATE artists SET ai_mode='DRAFT',appointment_waiver_send_enabled=true,appointment_waiver_send_minutes=120 WHERE id=$1",[artist]);
  await local.query("UPDATE clients SET phone='+15555550123',sms_opt_in=true,date_of_birth='1990-01-01' WHERE id=$1",[client]);
  await local.query("INSERT INTO services(id,organization_id,artist_id,name,service_type,duration_minutes,pricing_type,base_price_cents) VALUES($1,$2,$3,'Synthetic consent routing','TATTOO',90,'FLAT',12500)",[service,org,artist]);
  const form={id:randomUUID(),artistId:artist,serviceId:null,audience:'ADULT',priority:100,active:true,metadata:{serviceTypeScope:'TATTOO'}};
  const {buildConsentStarter}=await import('@/packages/waivers/consent-starters');
  const {preparedConsentToken,preparePaidAppointmentConsent}=await import('@/packages/waivers/prepare-paid.server');
  const {db}=await import('@/packages/db/src');
  const definition=buildConsentStarter('TATTOO','Synthetic studio','Synthetic artist').definition;
  definition.fields=definition.fields?.filter(field=>field.type!=='PHOTO_ID');
  const template=randomUUID();
  await local.query('INSERT INTO waiver_templates(id,organization_id,name,body) VALUES($1,$2,$3,$4)',[template,org,'Adult tattoo',definition.body]);
  await local.query("INSERT INTO external_waiver_forms(id,organization_id,artist_id,provider,name,form_url,audience,active,metadata) VALUES($1,$2,$3,'MAIA','Adult tattoo','/waiver','ADULT',true,$4)",[form.id,org,artist,JSON.stringify({templateId:template,definition,serviceTypeScope:'TATTOO'})]);
  for(const type of ['TATTOO','PIERCING','BARBER','NAILS','HAIR','MASSAGE','ESTHETICS','OTHER']){
   await local.query('DELETE FROM external_waiver_assignments WHERE appointment_id=$1',[appointment]);
   await local.query('DELETE FROM automation_jobs WHERE appointment_id=$1',[appointment]);
   await local.query('UPDATE services SET service_type=$2 WHERE id=$1',[service,type]);
   await local.query("UPDATE appointments SET service_id=$2,status='PAYMENT_PENDING',deposit_status='PENDING',starts_at='2035-06-01T18:00:00Z',ends_at='2035-06-01T19:30:00Z' WHERE id=$1",[appointment,service]);
   await local.query("UPDATE payments SET status='PENDING',provider_payment_intent_id=null WHERE id=$1",[ledger]);
   if(type==='TATTOO'){
    const metadata=(await local.query('SELECT metadata FROM external_waiver_forms WHERE id=$1',[form.id])).rows[0].metadata;
    await local.query("UPDATE external_waiver_forms SET metadata=jsonb_set(metadata,'{definition}','null') WHERE id=$1",[form.id]);
    assert.equal((await deliver()).status,503,'Preparation failure must request a webhook retry');
    assert.equal((await status()).status,'PAID','Settled payment accounting must survive preparation failure');
    await local.query('UPDATE external_waiver_forms SET metadata=$2 WHERE id=$1',[form.id,JSON.stringify(metadata)]);
   }
   assert.equal((await deliver()).status,200);
   assert.deepEqual((await local.query('SELECT status,deposit_status FROM appointments WHERE id=$1',[appointment])).rows[0],{status:'CONFIRMED',deposit_status:'PAID'});
   const jobs=async()=>(await local.query("SELECT run_at,status,attempt_count FROM automation_jobs WHERE appointment_id=$1 AND type='APPOINTMENT_WAIVER_SEND'",[appointment])).rows;
   const rows=await jobs();assert.equal(rows.length,['TATTOO','PIERCING'].includes(type)?1:0,type);
   if(rows.length){assert.equal(rows[0].run_at.toISOString(),'2035-06-01T16:00:00.000Z');assert.equal(rows[0].status,'PENDING');assert.equal(rows[0].attempt_count,0);}
   const assignments=(await local.query('SELECT * FROM external_waiver_assignments WHERE appointment_id=$1',[appointment])).rows;
   assert.equal(assignments.length,type==='TATTOO'?1:0,type);
   if(assignments.length){assert.equal(assignments[0].status,'PENDING');assert.equal(assignments[0].sent_at,null);assert.ok(assignments[0].native_version_id);}
   assert.equal(selectWaiverForm([form],{artistId:artist,serviceId:service,serviceType:type,isMinor:false})?.id??null,type==='TATTOO'?form.id:null,type);
   assert.equal((await deliver()).status,200);assert.equal((await jobs()).length,rows.length,'Duplicate webhook must not duplicate consent');
  }
  await t.test('short-notice paid deposits schedule immediately inside five minutes and never after appointment start',async()=>{
   await local.query("UPDATE services SET service_type='TATTOO' WHERE id=$1",[service]);
   for(const remainingMinutes of [119,90,30,10,4,1,0,-10]){
    await local.query('DELETE FROM external_waiver_assignments WHERE appointment_id=$1',[appointment]);
    await local.query('DELETE FROM automation_jobs WHERE appointment_id=$1',[appointment]);
    const startsAt=new Date(Date.now()+remainingMinutes*60_000),endsAt=new Date(startsAt.getTime()+90*60_000);
    await local.query("UPDATE appointments SET status='PAYMENT_PENDING',deposit_status='PENDING',starts_at=$2,ends_at=$3 WHERE id=$1",[appointment,startsAt,endsAt]);
    await local.query("UPDATE payments SET status='PENDING',provider_payment_intent_id=null WHERE id=$1",[ledger]);
    const before=Date.now();assert.equal((await deliver()).status,200);const after=Date.now();
    assert.deepEqual((await local.query('SELECT status,deposit_status FROM appointments WHERE id=$1',[appointment])).rows[0],{status:'CONFIRMED',deposit_status:'PAID'});
    const jobs=async()=>(await local.query("SELECT run_at,status,attempt_count FROM automation_jobs WHERE appointment_id=$1 AND type='APPOINTMENT_WAIVER_SEND'",[appointment])).rows;
    const rows=await jobs();assert.equal(rows.length,remainingMinutes>0?1:0,remainingMinutes+' minutes remaining');
    if(rows.length){
     const delay=remainingMinutes<=5?0:300_000;
     assert.ok(rows[0].run_at.getTime()>=before+delay);assert.ok(rows[0].run_at.getTime()<=after+delay);
     assert.ok(rows[0].run_at.getTime()<startsAt.getTime());assert.equal(rows[0].status,'PENDING');assert.equal(rows[0].attempt_count,0);
    }
    const saved=await db.query.externalWaiverAssignments.findFirst({where:(a,{eq})=>eq(a.appointmentId,appointment)});
    assert.equal((await local.query('SELECT count(*)::int n FROM messages')).rows[0].n,0,'Preparing consent must not create a message');
    assert.ok(saved);assert.equal(saved.status,'PENDING');assert.equal(saved.sentAt,null);assert.ok(saved.nativeVersionId);
    const token=preparedConsentToken(saved);assert.ok(token);assert.equal(JSON.stringify(saved.providerMetadata).includes(token),false);
    assert.equal((await deliver()).status,200);assert.equal((await jobs()).length,rows.length);
    assert.equal((await local.query('SELECT count(*)::int n FROM external_waiver_assignments WHERE appointment_id=$1',[appointment])).rows[0].n,1);
    if(remainingMinutes===4){
     const {processAppointmentAutomationJob}=await import('@/packages/automations/appointment-processor.server');
     const {automationJobs}=await import('@/packages/db/src/schema');const {eq}=await import('drizzle-orm');
     const lock=randomUUID();await local.query("UPDATE automation_jobs SET status='PROCESSING',lock_token=$2 WHERE appointment_id=$1 AND type='APPOINTMENT_WAIVER_SEND'",[appointment,lock]);
     const [job]=await db.select().from(automationJobs).where(eq(automationJobs.appointmentId,appointment));
     const result=await processAppointmentAutomationJob(job);
     assert.notEqual(result.status,'COMPLETED','No provider send is configured in this synthetic test');
     const [kept]=await db.select().from((await import('@/packages/db/src/schema')).externalWaiverAssignments).where(eq((await import('@/packages/db/src/schema')).externalWaiverAssignments.id,saved.id));
     assert.equal(preparedConsentToken(kept),token,'Delivery failure must retain prepared form access');
     assert.equal((await local.query('SELECT count(*)::int n FROM external_waiver_assignments WHERE appointment_id=$1',[appointment])).rows[0].n,1);
     const generated=(await local.query('SELECT metadata,external_message_id FROM messages')).rows;
     assert.equal(generated.length,1);assert.equal(generated[0].metadata.waiverAssignmentId,saved.id);assert.equal(generated[0].external_message_id,null);
     await local.query('UPDATE automation_jobs SET result_message_id=null WHERE appointment_id=$1',[appointment]);
     await local.query('DELETE FROM messages');
    }
    if(remainingMinutes===1){
     await local.query("UPDATE appointments SET starts_at=now()-interval '1 minute' WHERE id=$1",[appointment]);
     const {getWaiverLink}=await import('@/packages/ai/src/tools');
     assert.equal((await getWaiverLink({organizationId:org,artistId:artist,clientId:client,conversationId:randomUUID(),channel:'SMS'},appointment)).assignmentId,saved.id);
     const {GET:openPrepared}=await import('@/app/api/waiver-assignments/[id]/link/route');
     const owner=randomUUID(),foreignOwner=randomUUID(),ownerCookie='c'.repeat(64),foreignCookie='d'.repeat(64);
     await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,'prepared@example.test','Synthetic owner','OWNER'),($3,$4,'foreign@example.test','Foreign owner','OWNER')",[owner,org,foreignOwner,foreign]);
     await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic'),($2,'synthetic')",[owner,foreignOwner]);
     for(const [user,cookie] of [[owner,ownerCookie],[foreignOwner,foreignCookie]])await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(cookie).digest('hex'),user]);
     const open=(cookie:string)=>openPrepared(new NextRequest('https://sandbox.example/api/waiver-assignments/'+saved.id+'/link',{headers:{cookie:'inkflow_session='+cookie}}),{params:Promise.resolve({id:saved.id})});
     assert.equal((await open(foreignCookie)).status,404);
     await local.query("UPDATE users SET role='ARTIST' WHERE id=$1",[owner]);assert.equal((await open(ownerCookie)).status,404);
     await local.query("UPDATE users SET role='OWNER' WHERE id=$1",[owner]);
     const redirect=await open(ownerCookie);assert.equal(redirect.status,307);assert.match(redirect.headers.get('cache-control')||'',/no-store/);assert.ok(redirect.headers.get('location')?.includes('/waiver/s/'));
     const {GET:readForm}=await import('@/app/api/public/waivers/native/route');
     const response=await readForm(new NextRequest('http://localhost/api/public/waivers/native?token='+token));
     assert.equal(response.status,200,'Prepared form remains accessible after appointment start');
     assert.equal(await db.transaction(tx=>preparePaidAppointmentConsent(tx,foreign,appointment)),null);
    }
   }
  });
  assert.equal((await local.query('SELECT ai_mode FROM artists WHERE id=$1',[artist])).rows[0].ai_mode,'DRAFT');
  assert.equal((await local.query('SELECT count(*)::int n FROM messages')).rows[0].n,0);
 });
 await t.test('paid Square booking prepares a date-specific confirmation draft after the invoice without sending',async()=>{
  const conversation=randomUUID();
  await local.query("INSERT INTO conversations(id,organization_id,artist_id,client_id,channel,status,ai_enabled,inbound_version) VALUES($1,$2,$3,$4,'SMS','OPEN',true,5)",[conversation,org,artist,client]);
  const source=randomUUID();
  await local.query("INSERT INTO messages(id,conversation_id,sender_type,role,content,created_at) VALUES($1,$2,'CLIENT','user','Yes, that time works',now()-interval '2 minutes')",[source,conversation]);
  await local.query("INSERT INTO messages(conversation_id,sender_type,role,content,metadata,created_at) VALUES($1,'ARTIST','assistant','Please pay your deposit',$2,now()-interval '1 minute')",[conversation,JSON.stringify({status:'sent'})]);
  await local.query("UPDATE appointments SET conversation_id=$2,status='PAYMENT_PENDING',deposit_status='PENDING',starts_at='2035-01-09T19:00:00Z',ends_at='2035-01-09T20:30:00Z' WHERE id=$1",[appointment,conversation]);
  await local.query("UPDATE organizations SET timezone='America/Denver' WHERE id=$1",[org]);
  await local.query("UPDATE payments SET status='PENDING',provider_payment_intent_id=null WHERE id=$1",[ledger]);
  assert.equal((await deliver()).status,200);
  const {latestDraft,claimReplyDraft,finishReplyDraft}=await import('@/packages/inbox/drafts.server');
  const {preparePaidConfirmationDraft}=await import('@/packages/inbox/paid-confirmation.server');
  const draft=await latestDraft(org,conversation,5,'DRAFT');assert.ok(draft);assert.match(draft.body,/Appointment confirmed for/);assert.match(draft.body,/Jan 9, 2035/);assert.match(draft.body,/12:00 PM MST/);assert.match(draft.body,/deposit/);assert.equal(draft.paidConfirmation?.appointmentId,appointment);assert.equal(draft.sourceMessageId,source);
  assert.equal((await local.query('SELECT count(*)::int n FROM messages')).rows[0].n,2,'No confirmation was sent or inserted as a delivered message');
  assert.equal((await deliver()).status,200);assert.equal((await local.query("SELECT count(*)::int n FROM conversation_events WHERE conversation_id=$1 AND action='AI_DRAFT_CREATED'",[conversation])).rows[0].n,1);
  assert.equal((await preparePaidConfirmationDraft(foreign,appointment,conversation)).prepared,false);
  assert.equal(await claimReplyDraft(org,conversation,draft.id),true,'Artist may review a payment-triggered draft after an outgoing invoice');await finishReplyDraft(org,conversation,draft.id,'PENDING');
  await local.query("UPDATE appointments SET status='CANCELLED' WHERE id=$1",[appointment]);assert.equal(await latestDraft(org,conversation,5,'DRAFT'),null);assert.equal(await claimReplyDraft(org,conversation,draft.id),false);
  await local.query("UPDATE appointments SET status='CONFIRMED',schedule_revision=schedule_revision+1 WHERE id=$1",[appointment]);assert.equal(await latestDraft(org,conversation,5,'DRAFT'),null);assert.equal(await claimReplyDraft(org,conversation,draft.id),false);
 });
 const {createDepositRequest}=await import('@/packages/ai/src/tools');
 const nextAppointment=randomUUID();
 await local.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,starts_at,ends_at,status,deposit_cents,payment_provider,scheduling_provider) VALUES($1,$2,$3,$4,'2030-02-01','2030-02-02','PAYMENT_PENDING',3000,'SQUARE','INTERNAL')",[nextAppointment,org,artist,client]);
 const context={organizationId:org,artistId:artist,clientId:client,conversationId:randomUUID()} as any;
 const link=await createDepositRequest(context,nextAppointment);assert.equal(link.provider,'SQUARE');assert.equal(links,1);
 const saved=(await local.query('SELECT square_merchant_id,square_location_id,square_environment,checkout_url,provider_payment_intent_id FROM payments WHERE appointment_id=$1',[nextAppointment])).rows[0];
 assert.deepEqual(saved,{square_merchant_id:'merchant',square_location_id:'location',square_environment:'sandbox',checkout_url:'https://sandbox.square.link/u/synthetic',provider_payment_intent_id:null});
 await createDepositRequest(context,nextAppointment);assert.equal(links,1);
 await assert.rejects(createDepositRequest({...context,organizationId:foreign},nextAppointment),/not found/);
 await local.query('UPDATE scheduling_connections SET square_payments_authorized=false WHERE artist_id=$1',[artist]);
 await assert.rejects(createDepositRequest(context,nextAppointment),/owner must authorize/);
 await local.query('UPDATE scheduling_connections SET square_payments_authorized=true WHERE artist_id=$1',[artist]);
 process.env.SQUARE_ENVIRONMENT='production';assert.equal((await deliver()).status,503);process.env.SQUARE_ENVIRONMENT='sandbox';
 await local.query("UPDATE scheduling_connections SET external_account_id='changed' WHERE artist_id=$1",[artist]);assert.equal((await deliver()).status,409);
 }finally{vars.forEach((k,i)=>{if(previous[i]===undefined)delete process.env[k];else process.env[k]=previous[i];});await local.end();await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);await admin.end();}
});
