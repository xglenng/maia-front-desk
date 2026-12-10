import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {db,pool} from '@/packages/db/src';
const socket=process.env.MAIA_REVIEW_TEST_SOCKET;
test('review follow-ups use artist settings, completion timing and unsent scoped drafts',{skip:!socket},async t=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[A-Za-z0-9]+$/);
 const local=new Pool({host:socket,port:55449,database:'maia_forms_test',user:process.env.USER});
 try{
  assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,`${socket}/data`);
  // Exercise the migration against the previously deployed constraint.
  await local.query(readFileSync('packages/db/staging/schema.sql','utf8').replace('IN (2, 24, 48, 72, 168)','IN (24, 48, 72, 168)'));
  await local.query(readFileSync('packages/db/drizzle/0045_review_followup_two_hours.sql','utf8'));
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  t.mock.method(globalThis,'fetch',async()=>{throw Error('No provider requests permitted');});
  const {scheduleAppointmentCompletionFollowups}=await import('../lifecycle.server');
  const {processAppointmentAutomationJob}=await import('../appointment-processor.server');
  const {prepareReviewFollowupDraft}=await import('@/packages/inbox/review-followup.server');
  const {latestDraft,claimReplyDraft,finishReplyDraft}=await import('@/packages/inbox/drafts.server');
  const {automationJobs}=await import('@/packages/db/src/schema');const {eq}=await import('drizzle-orm');
  const {GET,PUT}=await import('../../../app/api/automations/settings/route');
  const org=randomUUID(),other=randomUUID(),artist=randomUUID(),peer=randomUUID(),client=randomUUID(),appt=randomUUID(),conv=randomUUID(),owner=randomUUID();
  await local.query("INSERT INTO organizations(id,name,slug) VALUES($1,'Synthetic Studio','review-test'),($2,'Other','review-other')",[org,other]);
  await local.query("INSERT INTO artists(id,organization_id,display_name,ai_mode,receptionist_enabled,review_followup_enabled,review_followup_hours,google_review_url,review_followup_message) VALUES($1,$2,'Artist','DRAFT',true,true,2,'https://g.page/r/fixture/review','Thanks for visiting!'),($3,$4,'Foreign','DRAFT',true,false,24,null,null)",[artist,org,peer,other]);
  await local.query("INSERT INTO clients(id,organization_id,first_name,phone,sms_opt_in,sms_consent_status) VALUES($1,$2,'Synthetic','+12025550123',true,'OPTED_IN')",[client,org]);
  await local.query("INSERT INTO conversations(id,organization_id,artist_id,client_id,channel,status,ai_enabled,ai_reply_mode,inbound_version) VALUES($1,$2,$3,$4,'SMS','OPEN',true,'DRAFT',1)",[conv,org,artist,client]);
  await local.query("INSERT INTO messages(conversation_id,sender_type,role,content,created_at) VALUES($1,'CLIENT','user','Thanks',now()-interval '2 minutes'),($1,'ARTIST','assistant','See you soon',now()-interval '1 minute')",[conv]);
  const completedAt=new Date('2035-01-08T22:00:00Z');
  await local.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,conversation_id,starts_at,ends_at,status,completed_at,price_cents,deposit_cents,deposit_status,scheduling_provider) VALUES($1,$2,$3,$4,$5,'2035-01-08T21:00:00Z','2035-01-08T22:00:00Z','COMPLETED',$6,0,0,'NOT_REQUIRED','INTERNAL')",[appt,org,artist,client,conv,completedAt]);
  await scheduleAppointmentCompletionFollowups(appt,completedAt);await scheduleAppointmentCompletionFollowups(appt,completedAt);
  let rows=(await local.query("SELECT * FROM automation_jobs WHERE appointment_id=$1 AND type='REVIEW_FOLLOWUP'",[appt])).rows;
  assert.equal(rows.length,1);assert.equal(rows[0].run_at.toISOString(),'2035-01-09T00:00:00.000Z');
  const lock=randomUUID();await local.query("UPDATE automation_jobs SET status='PROCESSING',lock_token=$2 WHERE id=$1",[rows[0].id,lock]);
  const [job]=await db.select().from(automationJobs).where(eq(automationJobs.id,rows[0].id));
  assert.equal((await processAppointmentAutomationJob(job)).status,'COMPLETED');
  let draft=await latestDraft(org,conv,1,'DRAFT');assert.ok(draft);assert.match(draft.body,/Synthetic Studio: Thanks for visiting!/);assert.match(draft.body,/https:\/\/g.page\/r\/fixture\/review/);
  assert.equal((await local.query('SELECT count(*)::int n FROM messages')).rows[0].n,2,'No outgoing message is created');
  await prepareReviewFollowupDraft(org,appt,completedAt.toISOString());
  assert.equal((await local.query("SELECT count(*)::int n FROM conversation_events WHERE action='AI_DRAFT_CREATED'")).rows[0].n,1);
  assert.equal((await prepareReviewFollowupDraft(other,appt,completedAt.toISOString())).prepared,false);
  assert.equal(await claimReplyDraft(other,conv,draft.id),false);
  assert.equal(await claimReplyDraft(org,conv,draft.id),true,'Can review after the last outgoing message');
  await finishReplyDraft(org,conv,draft.id,'PENDING');
  for(const change of ["UPDATE clients SET sms_opt_in=false", "UPDATE appointments SET status='CANCELLED'", "UPDATE artists SET google_review_url='https://g.page/r/changed/review' WHERE id='"+artist+"'", "UPDATE conversations SET status='HUMAN_TAKEOVER'"]){
   await local.query(change);
   assert.equal(await latestDraft(org,conv,1,'DRAFT'),null);assert.equal(await claimReplyDraft(org,conv,draft.id),false);
   await local.query("UPDATE clients SET sms_opt_in=true; UPDATE appointments SET status='COMPLETED'; UPDATE conversations SET status='OPEN'");
   await local.query("UPDATE artists SET google_review_url='https://g.page/r/fixture/review' WHERE id=$1",[artist]);
  }
  const secondAppt=randomUUID();
  await local.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,conversation_id,starts_at,ends_at,status,completed_at,price_cents,deposit_cents,deposit_status,scheduling_provider) VALUES($1,$2,$3,$4,$5,'2035-01-09T21:00:00Z','2035-01-09T22:00:00Z','COMPLETED',$6,0,0,'NOT_REQUIRED','INTERNAL')",[secondAppt,org,artist,client,conv,completedAt]);
  assert.equal((await prepareReviewFollowupDraft(org,secondAppt,completedAt.toISOString())).code,'REVIEW_DRAFT_BUSY');
  assert.equal((await latestDraft(org,conv,1,'DRAFT'))?.id,draft.id,'Keep an existing unsent draft');
  await local.query("UPDATE conversations SET ai_reply_mode='ASSISTED' WHERE id=$1",[conv]);
  assert.equal((await prepareReviewFollowupDraft(org,secondAppt,completedAt.toISOString())).draftMode,false);
  await local.query("UPDATE conversations SET ai_reply_mode='DRAFT',status='HUMAN_TAKEOVER' WHERE id=$1",[conv]);
  assert.equal((await prepareReviewFollowupDraft(org,secondAppt,completedAt.toISOString())).code,'CONVERSATION_PAUSED');
  await local.query("UPDATE conversations SET status='OPEN' WHERE id=$1",[conv]);
  // Manually booked clients without chat history still get an unsent review draft.
  const walkin=randomUUID(),walkinAppt=randomUUID();
  await local.query("INSERT INTO clients(id,organization_id,first_name,phone,sms_opt_in,sms_consent_status) VALUES($1,$2,'Walkin','+12025550124',true,'OPTED_IN')",[walkin,org]);
  await local.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,starts_at,ends_at,status,completed_at,price_cents,deposit_cents,deposit_status,scheduling_provider) VALUES($1,$2,$3,$4,'2035-01-08T21:00:00Z','2035-01-08T22:00:00Z','COMPLETED',$5,0,0,'NOT_REQUIRED','INTERNAL')",[walkinAppt,org,artist,walkin,completedAt]);
  assert.equal((await prepareReviewFollowupDraft(org,walkinAppt,completedAt.toISOString())).prepared,true);
  const walkinConversation=(await local.query('SELECT id FROM conversations WHERE client_id=$1',[walkin])).rows[0].id;
  const walkinDraft=await latestDraft(org,walkinConversation,0,'DRAFT');assert.ok(walkinDraft);
  assert.equal(await claimReplyDraft(org,walkinConversation,walkinDraft.id),true);
  await finishReplyDraft(org,walkinConversation,walkinDraft.id,'PENDING');
  await local.query("UPDATE appointments SET status='NO_SHOW',completed_at=null WHERE id=$1",[walkinAppt]);
  assert.equal(await latestDraft(org,walkinConversation,0,'DRAFT'),null);
  assert.deepEqual((await scheduleAppointmentCompletionFollowups(walkinAppt,completedAt)).scheduled,[]);
  // The settings endpoint keeps tenant data isolated and accepts the migrated timing.
  const token='a'.repeat(64),digest=createHash('sha256').update(token).digest('hex');
  await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,'review-owner@example.invalid','Owner','OWNER')",[owner,org]);
  await local.query("INSERT INTO auth_credentials(user_id,password_hash,active) VALUES($1,'unusable',true)",[owner]);
  await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[digest,owner]);
  const req=(method:string,body?:unknown)=>new NextRequest('http://localhost/api/automations/settings',{method,headers:{origin:'http://localhost',cookie:`inkflow_session=${token}`,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const settings=await (await GET(req('GET'),{})).json();assert.equal(settings.artists.length,1);
  const {id,displayName,...values}=settings.selected;
  assert.equal((await PUT(req('PUT',{artistId:id,...values,reviewFollowupHours:2}),{})).status,200);
  assert.equal((await PUT(req('PUT',{artistId:peer,...values}),{})).status,404);
  assert.equal((await PUT(req('PUT',{artistId:id,...values,googleReviewUrl:'https://evil.example/review'}),{})).status,400);
  assert.equal((await PUT(req('PUT',{artistId:id,...values,reviewFollowupHours:3}),{})).status,400);
  const {GET:website}=await import('../../../app/api/studio/website/route');
  const oldOrigin=process.env.MAIA_INVOICE_PUBLIC_URL;process.env.MAIA_INVOICE_PUBLIC_URL='https://app.maia.gavakatasoftware.com';
  try{
   const response=await website(new NextRequest('http://localhost/api/studio/website?from=settings',{headers:{cookie:`inkflow_session=${token}`}}),{});
   assert.equal(response.status,307);assert.equal(response.headers.get('location'),'https://app.maia.gavakatasoftware.com/a/review-test?from=settings');
  }finally{if(oldOrigin===undefined)delete process.env.MAIA_INVOICE_PUBLIC_URL;else process.env.MAIA_INVOICE_PUBLIC_URL=oldOrigin;}
 }finally{await local.end();}
});
