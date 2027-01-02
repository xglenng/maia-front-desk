import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { NextRequest } from 'next/server';
import { pool } from '@/packages/db/src';
import { buildRequestStarter } from '../request-starters';
import { buildConsentStarter } from '../consent-starters';

const container=process.env.MAIA_REQUEST_TEST_CONTAINER;
test('request migration and routes support isolated forms, uploads, retries and per-user notifications',{skip:!container},async t=>{
  assert.match(container!,/^[a-f0-9]{64}$/);
  const label=execFileSync('docker',['inspect','--format','{{index .Config.Labels "maia-purpose"}}',container!],{encoding:'utf8'}).trim();
  assert.equal(label,'request-integration');
  const mapping=execFileSync('docker',['port',container!,'5432/tcp'],{encoding:'utf8'}).trim();
  assert.match(mapping,/^127\.0\.0\.1:\d+$/);
  const port=Number(mapping.split(':')[1]);
  const schema=`request_fixture_${randomUUID().replaceAll('-','')}`;
  const journalSchema=`${schema}_journal`;
  const local=new Pool({host:'127.0.0.1',port,user:'postgres',password:'synthetic-local-only',database:'maia_request_test',options:`-c search_path=${schema}`,max:8});
  const previousKey=process.env.COMPLIANCE_ENCRYPTION_KEY;
  const testKey=randomBytes(32).toString('base64');
  const previousFallback=process.env.TWILIO_ENCRYPTION_KEY;
  process.env.COMPLIANCE_ENCRYPTION_KEY=testKey;
  delete process.env.TWILIO_ENCRYPTION_KEY;
  const migrationFolder=mkdtempSync(join(tmpdir(),'maia-request-journal-'));
  const journal=JSON.parse(readFileSync('packages/db/drizzle/meta/_journal.json','utf8'));
  journal.entries=journal.entries.filter((entry:{idx:number})=>entry.idx<=38);
  mkdirSync(join(migrationFolder,'meta'));
  writeFileSync(join(migrationFolder,'meta/_journal.json'),JSON.stringify(journal));
  for(const entry of journal.entries)writeFileSync(join(migrationFolder,entry.tag+'.sql'),readFileSync('packages/db/drizzle/'+entry.tag+'.sql','utf8'));
  let createdSchema=false,createdJournal=false;
  try {
    assert.equal((await local.query('SELECT current_database() AS name')).rows[0].name,'maia_request_test');
    assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,'/var/lib/postgresql/data');
    await local.query(`CREATE SCHEMA ${schema}`);createdSchema=true;
    await local.query(readFileSync('packages/db/staging/schema.sql','utf8').replaceAll('"public".',`"${schema}".`));
    const snapshotColumns=(await local.query("SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=$1 AND table_name IN ('request_forms','request_submissions','request_attachments','request_notifications') ORDER BY table_name,ordinal_position",[schema])).rows;
    await local.query("DROP TRIGGER consent_assignment_version_retention ON external_waiver_assignments; DROP TRIGGER published_consent_template_retention ON waiver_templates; DROP TABLE consent_form_drafts; ALTER TABLE external_waiver_assignments DROP COLUMN native_version_id; DROP TABLE consent_form_versions; DROP FUNCTION protect_consent_assignment_version(),protect_published_consent_template(),protect_published_consent_version();");
    await local.query('DROP TABLE auth_passkey_challenges, auth_passkeys; DROP INDEX auth_sessions_token_user_uidx');
    await local.query('DROP TABLE invoice_notifications; DROP INDEX studio_invoices_id_organization_uidx');
    await local.query('DROP TABLE request_notifications, request_attachments, request_submissions, request_forms');
    await local.query('ALTER TABLE organizations DROP COLUMN industries, DROP COLUMN staff_term, DROP COLUMN consent_forms_enabled, DROP COLUMN request_forms_enabled');
    await local.query(`CREATE SCHEMA ${journalSchema}`);createdJournal=true;
    await local.query(`CREATE TABLE ${journalSchema}.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)`);
    const previousHash=createHash('sha256').update(readFileSync('packages/db/drizzle/0033_appointment_location.sql')).digest('hex');
    await local.query(`INSERT INTO ${journalSchema}.__drizzle_migrations(hash,created_at) VALUES($1,$2)`,[previousHash,1795460400000]);
    await migrate(drizzle(local),{migrationsFolder:migrationFolder,migrationsSchema:journalSchema});
    await migrate(drizzle(local),{migrationsFolder:migrationFolder,migrationsSchema:journalSchema});
    assert.equal((await local.query(`SELECT count(*)::int AS n FROM ${journalSchema}.__drizzle_migrations`)).rows[0].n,6);
    assert.deepEqual((await local.query("SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=$1 AND table_name IN ('request_forms','request_submissions','request_attachments','request_notifications') ORDER BY table_name,ordinal_position",[schema])).rows,snapshotColumns);
    t.mock.method(pool,'query',local.query.bind(local));
    t.mock.method(pool,'connect',local.connect.bind(local));
    t.mock.method(globalThis,'fetch',async()=>{throw Error('External requests are forbidden in this test.');});
    const {GET:listForms,POST:saveForm}=await import('@/app/api/request-forms/route');
    const {GET:publicForm,POST:submit}=await import('@/app/api/public/request-forms/route');
    const {GET:notifications,POST:readNotification}=await import('@/app/api/request-notifications/route');
    const {GET:listRequests}=await import('@/app/api/requests/route');
    const {GET:details}=await import('@/app/api/requests/[id]/route');
    const {GET:image}=await import('@/app/api/requests/[id]/images/[imageId]/route');
    const {GET:consentList,POST:createConsent}=await import('@/app/api/waiver-integrations/route');
    const {GET:readConsent,POST:signConsent}=await import('@/app/api/public/waivers/native/route');
    const {GET:readIndustry,PUT:saveIndustry}=await import('@/app/api/studio/industry/route');
    const {POST:signup}=await import('@/app/api/auth/signup/route');
    const {suggestedStarters}=await import('../starter-catalog');
    const {publicSiteIndustry}=await import('@/packages/studio/public-site-policy');
    const signupBody={studioName:'Fresh Barber Studio',ownerName:'Synthetic Owner',artistName:'Synthetic Barber',email:'barber-signup@example.test',password:'synthetic-test-password', contactPhone: '3035550123'};
    const signupRequest=(industry:string)=>new NextRequest('http://localhost/api/auth/signup',{
      method:'POST',headers:{origin:'http://localhost','content-type':'application/json'},
      body:JSON.stringify({...signupBody,industry}),
    });
    assert.equal((await signup(signupRequest('UNKNOWN'))).status,400);
    const signupResponse=await signup(signupRequest('BARBER'));
    assert.equal(signupResponse.status,201,await signupResponse.clone().text());
    const signupPayload=await signupResponse.clone().json();
    const rawVerificationToken=randomBytes(32).toString('hex');
    await local.query("UPDATE studio_email_verifications SET token_hash=$2,expires_at=now()+interval '10 minutes' WHERE organization_id=$1",[
      signupPayload.organizationId,createHash('sha256').update(rawVerificationToken).digest('hex')
    ]);
    const {completeStudioEmailVerification}=await import('@/packages/auth/email-verification.server');
    assert.equal(await completeStudioEmailVerification(rawVerificationToken),true);
    const signupCookie=signupResponse.headers.get('set-cookie')!.split(';')[0];
    const savedIndustryResponse=await readIndustry(new NextRequest('http://localhost/api/studio/industry',{headers:{cookie:signupCookie}}),undefined);
    assert.equal(savedIndustryResponse.status,200);
    const freshSettings=(await savedIndustryResponse.json()).settings;
    assert.deepEqual(freshSettings.industries,['BARBER']);
    assert.equal(freshSettings.staffTerm,'barber');
    assert.deepEqual(suggestedStarters(freshSettings,'ANY').requests.map(item=>item.kind),['BARBER_REQUEST']);
    assert.deepEqual(publicSiteIndustry(freshSettings.industries).requestTypes,['BARBER_REQUEST']);
    const sharp=(await import('sharp')).default;
    const org=randomUUID(),other=randomUUID(),owner=randomUUID(),artistUser=randomUUID(),peerUser=randomUUID(),foreignUser=randomUUID(),artist=randomUUID(),peer=randomUUID(),foreignArtist=randomUUID();
    const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
    await local.query("INSERT INTO organizations(id,name,slug) VALUES($1,'Synthetic studio','request-test'),($2,'Other studio','request-other')",[org,other]);
    for (const [id,orgId,role,cookie] of [[owner,org,'OWNER','a'],[artistUser,org,'ARTIST','b'],[peerUser,org,'ARTIST','c'],[foreignUser,other,'OWNER','d']]) {
      await local.query('INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,$3,$4,$5)',[id,orgId,`${cookie}@example.test`,'Synthetic',role]);
      await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[id]);
      await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[hash(cookie.repeat(64)),id]);
    }
    await local.query("INSERT INTO artists(id,organization_id,user_id,display_name) VALUES($1,$2,$3,'Artist'),($4,$2,$5,'Peer'),($6,$7,$8,'Other')",[artist,org,artistUser,peer,peerUser,foreignArtist,other,foreignUser]);
    function authenticated(path:string,cookie:string,body?:object) {
      return new NextRequest(`http://localhost${path}`,{method:body?'POST':'GET',headers:{origin:'http://localhost',cookie:`inkflow_session=${cookie.repeat(64)}`,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    }
    const tattoo=buildRequestStarter('TATTOO_REQUEST');
    const piercing=buildRequestStarter('PIERCING_REQUEST');
    const definition={body:`${tattoo.body}\nSynthetic line`,fields:tattoo.fields};
    assert.equal((await saveForm(authenticated('/api/request-forms','b',{action:'CREATE',artistId:foreignArtist,name:tattoo.name,requestType:'TATTOO_REQUEST',definition}),undefined)).status,404);
    assert.equal((await saveForm(authenticated('/api/request-forms','b',{action:'CREATE',artistId:peer,name:tattoo.name,requestType:'TATTOO_REQUEST',definition}),undefined)).status,404);
    const created=await saveForm(authenticated('/api/request-forms','b',{action:'CREATE',artistId:artist,name:tattoo.name,requestType:'TATTOO_REQUEST',definition}),undefined);
    assert.equal(created.status,201,await created.clone().text());
    const tattooId=(await created.json()).id as string;
    const second=await saveForm(authenticated('/api/request-forms','b',{action:'CREATE',artistId:artist,name:piercing.name,requestType:'PIERCING_REQUEST',definition:{body:piercing.body,fields:piercing.fields}}),undefined);
    assert.equal(second.status,201,await second.clone().text());
    assert.equal((await (await consentList(authenticated('/api/waiver-integrations','a'),undefined)).json()).forms.length,0);
    assert.equal((await (await listForms(authenticated('/api/request-forms','c'),undefined)).json()).forms.length,0);
    assert.equal((await (await listForms(authenticated('/api/request-forms','d'),undefined)).json()).forms.length,0);
    const forms=(await (await listForms(authenticated('/api/request-forms','b'),undefined)).json()).forms as Array<{id:string;requestType:string;url:string;definition:{body:string}}>;
    const tattooForm=forms.find(item=>item.id===tattooId);
    const piercingForm=forms.find(item=>item.requestType==='PIERCING_REQUEST');
    assert.ok(tattooForm && piercingForm);
    const tattooToken=new URL(tattooForm.url).searchParams.get('token')!;
    const piercingToken=new URL(piercingForm.url).searchParams.get('token')!;
    assert.equal(tattooForm.definition.body,definition.body);
    assert.equal((await publicForm(new NextRequest(`http://localhost/api/public/request-forms?token=${tattooToken}`))).status,200);
    const png=await sharp({create:{width:20,height:30,channels:3,background:'#999999'}}).png().toBuffer();
    const file=new File([new Uint8Array(png)],'inspiration.png',{type:'image/png'});
    const malicious=new File(['not an image'],'fake.png',{type:'image/png'});
    const oversized=new File([new Uint8Array(5*1024*1024+1)],'large.png',{type:'image/png'});
    const answers={first_name:'Alex',last_name:'Example',phone:'3035550123',description:'A line\nAnother line',previous:'Other'};
    function post(token:string,idempotencyKey:string,answer:object,uploads:Record<string,File>={}) {
      const body=new FormData();
      body.set('payload',JSON.stringify({token,idempotencyKey,version:1,answers:answer}));
      for (const [id,value] of Object.entries(uploads)) body.set(`image:${id}`,value);
      return submit(new NextRequest('http://localhost/api/public/request-forms',{method:'POST',headers:{origin:'http://localhost'},body}));
    }
    const key=randomUUID();
    const forgedBody=new FormData();
    forgedBody.set('payload',JSON.stringify({token:tattooToken,idempotencyKey:key,version:1,answers}));
    assert.equal((await submit(new NextRequest('http://localhost/api/public/request-forms',{method:'POST',headers:{origin:'https://attacker.example'},body:forgedBody}))).status,403);
    assert.equal((await publicForm(new NextRequest(`http://localhost/api/public/request-forms?token=${'f'.repeat(48)}`))).status,404);
    process.env.COMPLIANCE_ENCRYPTION_KEY='invalid';
    assert.equal((await post(tattooToken,key,answers,{inspiration_1:file})).status,503);
    process.env.COMPLIANCE_ENCRYPTION_KEY=testKey;
    assert.equal((await post(tattooToken,key,answers,{inspiration_1:malicious})).status,400);
    assert.equal((await post(tattooToken,key,answers,{inspiration_1:oversized})).status,400);
    assert.equal((await post(tattooToken,key,answers,{unknown:file})).status,400);
    assert.equal((await post(tattooToken,key,{...answers,phone:'1234567'})).status,400);
    assert.equal((await local.query('SELECT count(*)::int AS n FROM request_submissions')).rows[0].n,0);
    const uploads={inspiration_1:file,inspiration_2:file,inspiration_3:file};
    const concurrent=await Promise.all([post(tattooToken,key,answers,uploads),post(tattooToken,key,answers,uploads)]);
    assert.deepEqual(concurrent.map(response=>response.status).sort(),[200,201]);
    assert.equal((await post(tattooToken,key,answers,uploads)).status,200);
    assert.equal((await post(tattooToken,key,{...answers,last_name:'Different'},uploads)).status,409);
    const saved=(await local.query('SELECT * FROM request_submissions')).rows;
    assert.equal(saved.length,1);assert.equal(saved[0].answers.phone,'+13035550123');
    assert.equal(saved[0].answers.description,'A line\nAnother line');
    const images=(await local.query('SELECT * FROM request_attachments')).rows;
    assert.equal(images.length,3);assert.ok(!images[0].encrypted_image.includes(png.toString('base64')));
    assert.equal((await local.query('SELECT count(*)::int AS n FROM request_notifications')).rows[0].n,2);
    assert.equal((await local.query('SELECT count(*)::int AS n FROM appointments')).rows[0].n,0);
    assert.equal((await local.query('SELECT count(*)::int AS n FROM payments')).rows[0].n,0);
    assert.equal((await local.query('SELECT count(*)::int AS n FROM sms_consent_evidence')).rows[0].n,0);
    const notificationList=async(cookie:string)=>(await (await notifications(authenticated('/api/request-notifications',cookie),undefined)).json());
    const ownerList=await notificationList('a'),artistList=await notificationList('b');
    assert.equal(ownerList.unread,1);assert.equal(artistList.unread,1);
    assert.equal(ownerList.notifications[0].clientName,'Alex Example');
    assert.equal((await notificationList('c')).unread,0);assert.equal((await notificationList('d')).unread,0);
    const notificationId=ownerList.notifications[0].id;
    assert.equal((await readNotification(authenticated('/api/request-notifications','c',{id:notificationId}),undefined)).status,404);
    assert.equal((await readNotification(authenticated('/api/request-notifications','d',{id:notificationId}),undefined)).status,404);
    assert.equal((await readNotification(authenticated('/api/request-notifications','a',{id:notificationId}),undefined)).status,200);
    assert.equal((await notificationList('a')).unread,0);assert.equal((await notificationList('b')).unread,1);
    const submittedList=async(cookie:string,query='')=>listRequests(authenticated(`/api/requests${query}`,cookie),undefined);
    const received=(await (await submittedList('a')).json()).requests;
    assert.equal(received.length,1);
    assert.equal(received[0].id,saved[0].id);
    assert.equal(received[0].clientName,'Alex Example');
    assert.equal('answers' in received[0],false);
    assert.equal((await (await submittedList('b')).json()).requests.length,1);
    assert.equal((await (await submittedList('c')).json()).requests.length,0);
    assert.equal((await (await submittedList('d')).json()).requests.length,0);
    assert.equal((await (await submittedList('a','?type=PIERCING_REQUEST')).json()).requests.length,0);
    assert.equal((await (await submittedList('a','?type=TATTOO_REQUEST')).json()).requests.length,1);
    assert.equal((await submittedList('a','?page=0')).status,400);
    assert.equal((await submittedList('a','?type=INVALID')).status,400);
    assert.equal((await listRequests(new NextRequest('http://localhost/api/requests'),undefined)).status,401);
    const getDetails=(cookie:string)=>details(authenticated(`/api/requests/${saved[0].id}`,cookie),{params:Promise.resolve({id:saved[0].id})});
    assert.equal((await getDetails('c')).status,404);assert.equal((await getDetails('d')).status,404);
    const detail=await getDetails('b');assert.equal(detail.status,200);assert.equal((await detail.json()).attachments.length,3);
    const getImage=(cookie:string)=>image(authenticated(`/api/requests/${saved[0].id}/images/${images[0].id}`,cookie),{params:Promise.resolve({id:saved[0].id,imageId:images[0].id})});
    assert.equal((await getImage('c')).status,404);assert.equal((await getImage('d')).status,404);
    const imageResponse=await getImage('a');assert.equal(imageResponse.status,200);assert.equal(imageResponse.headers.get('content-type'),'image/jpeg');
    await assert.rejects(local.query("INSERT INTO request_notifications(organization_id,submission_id,user_id) VALUES($1,$2,$3)",[other,saved[0].id,foreignUser]),{code:'23503'});
    await local.query("CREATE FUNCTION reject_request_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic failure'; END $$; CREATE TRIGGER reject_request_notification BEFORE INSERT ON request_notifications FOR EACH ROW EXECUTE FUNCTION reject_request_notification()");
    const retryKey=randomUUID();
    const piercingAnswers={first_name:'Casey',last_name:'Example',phone:'3035550111',previous:'Yes'};
    assert.equal((await post(tattooToken,retryKey,answers,uploads)).status,503);
    assert.equal((await local.query('SELECT count(*)::int AS n FROM request_submissions')).rows[0].n,1);
    assert.equal((await local.query('SELECT count(*)::int AS n FROM request_attachments')).rows[0].n,3);
    assert.equal((await local.query('SELECT count(*)::int AS n FROM request_notifications')).rows[0].n,2);
    await local.query('DROP TRIGGER reject_request_notification ON request_notifications; DROP FUNCTION reject_request_notification()');
    assert.equal((await post(tattooToken,retryKey,answers,uploads)).status,201);
    assert.equal((await post(tattooToken,retryKey,answers,uploads)).status,200);
    assert.equal((await post(piercingToken,retryKey,answers)).status,400); // Tattoo-only field is not accepted.
    assert.equal((await post(piercingToken,retryKey,piercingAnswers)).status,201);
    assert.equal((await post(piercingToken,retryKey,piercingAnswers)).status,200);
    assert.equal((await local.query('SELECT count(*)::int AS n FROM request_notifications')).rows[0].n,6);
    await local.query(readFileSync('packages/db/drizzle/0048_website_request_types.sql','utf8'));
    const createDraft=async()=>{
      const starter=buildRequestStarter('GENERAL_REQUEST');
      const response=await saveForm(authenticated('/api/request-forms','b',{
        action:'CREATE',artistId:artist,name:starter.name,requestType:'GENERAL_REQUEST',
        definition:{body:starter.body,fields:starter.fields},active:false
      }),undefined);
      assert.equal(response.status,201,await response.clone().text());
      return (await response.json()).id;
    };
    const retainedDraft=await createDraft(),duplicateDraft=await createDraft();
    const removeDraft=(cookie:string,formId:string,version:number)=>saveForm(authenticated('/api/request-forms',cookie,{
      action:'REMOVE_DRAFT',formId,version
    }),undefined);
    assert.equal((await removeDraft('d',duplicateDraft,1)).status,404);
    assert.equal((await removeDraft('c',duplicateDraft,1)).status,404);
    assert.equal((await removeDraft('a',duplicateDraft,2)).status,409);
    assert.equal((await removeDraft('a',tattooId,1)).status,409);
    const draftList=await (await listForms(authenticated('/api/request-forms','a'),undefined)).json();
    assert.equal(draftList.forms.find((form:{id:string})=>form.id===duplicateDraft).canRemove,true);
    assert.equal((await removeDraft('a',duplicateDraft,1)).status,200);
    assert.deepEqual((await local.query('SELECT id FROM request_forms WHERE id=ANY($1::uuid[])',[[retainedDraft,duplicateDraft]])).rows,[{id:retainedDraft}]);
    const updated={action:'UPDATE',formId:tattooId,name:'Updated tattoo request',definition,version:1,active:true};
    assert.equal((await saveForm(authenticated('/api/request-forms','c',updated),undefined)).status,404);
    assert.equal((await saveForm(authenticated('/api/request-forms','b',updated),undefined)).status,200);
    assert.equal((await saveForm(authenticated('/api/request-forms','b',updated),undefined)).status,409);
    assert.equal((await post(tattooToken,randomUUID(),answers,uploads)).status,409);
    assert.equal((await post(tattooToken,key,answers,uploads)).status,200);
    assert.equal((await saveForm(authenticated('/api/request-forms','b',{...updated,version:2,active:false}),undefined)).status,200);
    assert.equal((await removeDraft('a',tattooId,3)).status,409,'Inactive forms with client submissions are retained');
    assert.equal((await publicForm(new NextRequest(`http://localhost/api/public/request-forms?token=${tattooToken}`))).status,404);
    assert.equal((await post(tattooToken,key,answers,uploads)).status,200);
    assert.equal((await post(tattooToken,randomUUID(),answers,uploads)).status,404);
    const client=randomUUID(),appointment=randomUUID();
    await local.query("INSERT INTO clients(id,organization_id,first_name) VALUES($1,$2,'Synthetic')",[client,org]);
    await local.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,starts_at,ends_at,status,price_cents,deposit_cents,deposit_status,scheduling_provider) VALUES($1,$2,$3,$4,'2035-01-08 16:00:00','2035-01-08 17:00:00','CONFIRMED',100,0,'NOT_REQUIRED','INTERNAL')",[appointment,org,artist,client]);
    for (const [kind,token] of [['TATTOO','1'.repeat(48)],['PIERCING','2'.repeat(48)]] as const) {
      const starter=buildConsentStarter(kind,'Synthetic Studio','Synthetic Artist');
      const response=await createConsent(authenticated('/api/waiver-integrations','b',{action:'ADD_NATIVE_FORM',name:starter.name,definition:starter.definition,artistId:artist,audience:starter.audience}),undefined);
      assert.equal(response.status,201,await response.clone().text());
      const consentForm=(await response.json()).form;
      const settings={action:'UPDATE_FORM',formId:consentForm.id,category:'GENERAL',audience:'MINOR',artistId:artist,serviceId:null,priority:100,active:true,collectsMedicalData:false};
      assert.equal((await createConsent(authenticated('/api/waiver-integrations','b',settings),undefined)).status,409);
      assert.equal((await createConsent(authenticated('/api/waiver-integrations','b',{...settings,audience:'ADULT'}),undefined)).status,200);
      await local.query("INSERT INTO external_waiver_assignments(organization_id,waiver_form_id,appointment_id,client_id,tracking_token_hash) VALUES($1,$2,$3,$4,$5)",[org,consentForm.id,appointment,client,hash(token)]);
      assert.equal((await readConsent(new NextRequest(`http://localhost/api/public/waivers/native?token=${token}`))).status,200);
      const denied=await createConsent(authenticated('/api/waiver-integrations','b',settings),undefined);
      assert.equal(denied.status,409);assert.match((await denied.json()).error,/publish a new version/);
      assert.equal((await createConsent(authenticated('/api/waiver-integrations','c',settings),undefined)).status,404);
      assert.equal((await createConsent(authenticated('/api/waiver-integrations','d',settings),undefined)).status,404);
      const preserved=await (await readConsent(new NextRequest(`http://localhost/api/public/waivers/native?token=${token}`))).json();
      assert.equal(preserved.audience,'ADULT');assert.deepEqual(preserved.definition,starter.definition);
      assert.equal((await createConsent(authenticated('/api/waiver-integrations','a',{...settings,audience:'ADULT',priority:101}),undefined)).status,200);
      const consentAnswers={client_name:'Synthetic Client',date_of_birth:'1990-01-01',phone:'3035550123',address:'Synthetic address',procedure_description:'Synthetic',body_location:'Arm',appointment_date:'2035-01-08',adult:true,voluntary:true,questions:true,risks:true,aftercare:true,accuracy:true};
      const signed=await signConsent(new NextRequest('http://localhost/api/public/waivers/native',{method:'POST',headers:{origin:'http://localhost','content-type':'application/json'},body:JSON.stringify({token,signedName:'Synthetic Client',agreed:true,answers:consentAnswers,signature:{strokes:[[{x:0.1,y:0.5},{x:0.8,y:0.6}]]}})}));
      assert.equal(signed.status,200,await signed.clone().text());
    }
    assert.equal((await local.query('SELECT count(*)::int AS n FROM waiver_submissions')).rows[0].n,2);
    assert.equal((await local.query('SELECT count(*)::int AS n FROM request_notifications')).rows[0].n,6);
    await local.query(`WITH inserted AS (
      INSERT INTO request_submissions(organization_id,form_id,artist_id,request_type,client_name,definition,answers,idempotency_key,payload_hash)
      SELECT $1,$2,$3,'TATTOO_REQUEST','Synthetic pagination',$4::jsonb,'{}'::jsonb,gen_random_uuid(),repeat('0',64)
      FROM generate_series(1,51) RETURNING id
    ) INSERT INTO request_notifications(organization_id,submission_id,user_id) SELECT $1,id,$5 FROM inserted`,
    [org,tattooId,artist,JSON.stringify(definition),owner]);
    const firstPage=await notificationList('a');
    const secondPage=await (await notifications(authenticated('/api/request-notifications?page=2','a'),undefined)).json();
    assert.equal(firstPage.notifications.length,50);assert.equal(firstPage.hasMore,true);
    assert.equal(secondPage.notifications.length,4);assert.equal(secondPage.hasMore,false);
    assert.equal(firstPage.unread,secondPage.unread);
    assert.equal(new Set([...firstPage.notifications,...secondPage.notifications].map((item:{id:string})=>item.id)).size,54);
    assert.equal((await notifications(authenticated('/api/request-notifications?page=0','a'),undefined)).status,400);
    const legacySettings=await (await readIndustry(authenticated('/api/studio/industry','a'),undefined)).json();
    assert.deepEqual(legacySettings.settings,{industries:[],staffTerm:'artist',consentFormsEnabled:true,requestFormsEnabled:true});
    const settings={industries:['HAIR','NAILS'],staffTerm:'provider',consentFormsEnabled:false,requestFormsEnabled:true};
    const updateSettings=(cookie:string,values:object)=>saveIndustry(new NextRequest('http://localhost/api/studio/industry',{method:'PUT',headers:{origin:'http://localhost',cookie:`inkflow_session=${cookie.repeat(64)}`,'content-type':'application/json'},body:JSON.stringify(values)}),undefined);
    assert.equal((await updateSettings('b',settings)).status,403);
    assert.equal((await updateSettings('a',{...settings,industries:['UNKNOWN']})).status,400);
    assert.equal((await updateSettings('a',settings)).status,200);
    assert.deepEqual((await (await readIndustry(authenticated('/api/studio/industry','a'),undefined)).json()).settings,settings);
    assert.deepEqual((await (await readIndustry(authenticated('/api/studio/industry','d'),undefined)).json()).settings,legacySettings.settings);
    for (const consentFormsEnabled of [false,true]) for (const requestFormsEnabled of [false,true]) {
      const variant={...settings,consentFormsEnabled,requestFormsEnabled};
      assert.equal((await updateSettings('a',variant)).status,200);
      assert.deepEqual((await (await readIndustry(authenticated('/api/studio/industry','a'),undefined)).json()).settings,variant);
    }
    assert.equal((await updateSettings('a',settings)).status,200);
    const disabledConsent=buildConsentStarter('TATTOO','Synthetic Studio','Synthetic Artist');
    assert.equal((await createConsent(authenticated('/api/waiver-integrations','b',{action:'ADD_NATIVE_FORM',name:disabledConsent.name,definition:disabledConsent.definition,artistId:artist,audience:disabledConsent.audience}),undefined)).status,409);
    const {GET:archive}=await import('@/app/api/waiver-archive/route');
    const signedId=(await local.query('SELECT id FROM waiver_submissions LIMIT 1')).rows[0].id;
    assert.equal((await archive(authenticated(`/api/waiver-archive?id=${signedId}`,'b'),undefined)).status,200);
    assert.equal((await updateSettings('a',{...settings,requestFormsEnabled:false})).status,200);
    assert.equal((await saveForm(authenticated('/api/request-forms','b',{action:'CREATE',artistId:artist,name:piercing.name,requestType:'PIERCING_REQUEST',definition:{body:piercing.body,fields:piercing.fields}}),undefined)).status,409);
    assert.equal((await publicForm(new NextRequest(`http://localhost/api/public/request-forms?token=${piercingToken}`))).status,200);
    assert.equal((await getDetails('b')).status,200);
    assert.equal((await updateSettings('a',settings)).status,200);
    const {processAppointmentAutomationJob}=await import('@/packages/automations/appointment-processor.server');
    const {processClaimedAutomationJob}=await import('@/packages/automations/processor.server');
    const {getWaiverLink}=await import('@/packages/ai/src/tools');
    const {db}=await import('@/packages/db/src');
    const {automationJobs}=await import('@/packages/db/src/schema');
    const {eq}=await import('drizzle-orm');
    // Exercise the disabled-consent gate with a consent-applicable service.
    const consentService=randomUUID();
    await local.query("INSERT INTO services(id,organization_id,artist_id,service_type,name,duration_minutes,pricing_type) VALUES($1,$2,$3,'TATTOO','Consent test service',60,'FLAT')",[consentService,org,artist]);
    await local.query('UPDATE appointments SET service_id=$1 WHERE id=$2',[consentService,appointment]);
    await local.query('UPDATE artists SET appointment_waiver_send_enabled=true WHERE id=$1',[artist]);
    const jobId=randomUUID(),lock=randomUUID();
    await local.query("INSERT INTO automation_jobs(id,organization_id,artist_id,client_id,appointment_id,dedupe_key,type,run_at,status,lock_token,payload) VALUES($1,$2,$3,$4,$5,$6,'APPOINTMENT_WAIVER_SEND',now(),'PROCESSING',$7,'{\"scheduleRevision\":0}')",[jobId,org,artist,client,appointment,jobId,lock]);
    const [claimed]=await db.select().from(automationJobs).where(eq(automationJobs.id,jobId));
    assert.equal((await processAppointmentAutomationJob(claimed)).status,'CANCELLED');
    assert.equal((await local.query('SELECT last_error_code FROM automation_jobs WHERE id=$1',[jobId])).rows[0].last_error_code,'CONSENT_FORMS_DISABLED');
    await assert.rejects(getWaiverLink({organizationId:org,artistId:artist,clientId:client,conversationId:randomUUID(),channel:'SMS'},appointment),/disabled/);
    const reminderId=randomUUID(),reminderLock=randomUUID();
    await local.query("INSERT INTO automation_jobs(id,organization_id,artist_id,client_id,appointment_id,dedupe_key,type,run_at,status,lock_token,payload) VALUES($1,$2,$3,$4,$5,$6,'WAIVER_REMINDER',now(),'PROCESSING',$7,'{}')",[reminderId,org,artist,client,appointment,reminderId,reminderLock]);
    const [reminder]=await db.select().from(automationJobs).where(eq(automationJobs.id,reminderId));
    assert.equal((await processClaimedAutomationJob(reminder)).status,'CANCELLED');
    assert.equal((await local.query('SELECT last_error_code FROM automation_jobs WHERE id=$1',[reminderId])).rows[0].last_error_code,'CONSENT_FORMS_DISABLED');
    const assignedService=randomUUID(),otherService=randomUUID(),serviceForm=randomUUID();
    await local.query("INSERT INTO services(id,organization_id,artist_id,service_type,name,duration_minutes,pricing_type,base_price_cents) VALUES($1,$3,$4,'MASSAGE','Massage therapy',60,'FLAT',5000),($2,$3,$4,'NAILS','Nails',60,'FLAT',5000)",[assignedService,otherService,org,artist]);
    await local.query('UPDATE appointments SET service_id=$1 WHERE id=$2',[assignedService,appointment]);
    await local.query("INSERT INTO external_waiver_forms(id,organization_id,artist_id,service_id,provider,name,form_url,audience) VALUES($1,$2,$3,$4,'LINK','Synthetic other service','https://example.test/form','ANY')",[serviceForm,org,artist,otherService]);
    const {POST:assignWaiver}=await import('@/app/api/waiver-assignments/route');
    const badService=await assignWaiver(authenticated('/api/waiver-assignments','b',{action:'CREATE_LINK',appointmentId:appointment,externalWaiverFormId:serviceForm}),undefined);
    assert.equal(badService.status,409);
    await updateSettings('a',{...settings,consentFormsEnabled:true});
    const manual=buildConsentStarter('MASSAGE','Synthetic Studio','Synthetic Provider');
    const saveManual=(serviceId:string|null,active=true)=>createConsent(authenticated('/api/waiver-integrations','b',{
      action:'ADD_NATIVE_FORM',name:manual.name,definition:manual.definition,artistId:artist,
      audience:manual.audience,manualIndustry:'MASSAGE',serviceId,active,
    }),undefined);
    assert.equal((await saveManual(otherService)).status,400);
    assert.equal((await saveManual(null)).status,400);
    assert.equal((await saveManual(null,false)).status,201);
    const savedManual=await saveManual(assignedService);
    assert.equal(savedManual.status,201);
    const manualId=(await savedManual.json()).form.id;
    const createLink=(cookie:string,formId?:string)=>assignWaiver(authenticated('/api/waiver-assignments',cookie,{
      action:'CREATE_LINK',appointmentId:appointment,externalWaiverFormId:formId,
    }),undefined);
    assert.equal((await createLink('b')).status,409);
    assert.ok([403,404].includes((await createLink('d',manualId)).status));
    assert.ok([403,404].includes((await createLink('c',manualId)).status));
    const updateManual=(serviceId:string|null)=>createConsent(authenticated('/api/waiver-integrations','b',{
      action:'UPDATE_FORM',formId:manualId,category:'GENERAL',audience:'ADULT',artistId:artist,
      serviceId,active:true,priority:100,collectsMedicalData:false,
    }),undefined);
    assert.equal((await updateManual(null)).status,400);
    assert.equal((await updateManual(otherService)).status,400);
    assert.equal((await updateManual(assignedService)).status,200);
    await local.query("UPDATE clients SET date_of_birth='2025-01-01' WHERE id=$1",[client]);
    assert.equal((await createLink('b',manualId)).status,409);
    await local.query("UPDATE clients SET date_of_birth='1990-01-01' WHERE id=$1",[client]);
    const link=await createLink('b',manualId);
    assert.equal(link.status,201);
    const token=new URL((await link.json()).url).searchParams.get('waiverToken');
    const submitManual=(voluntary:boolean)=>signConsent(new NextRequest('http://localhost/api/public/waivers/native',{
      method:'POST',headers:{origin:'http://localhost','content-type':'application/json'},
      body:JSON.stringify({token,signedName:'Synthetic Client',agreed:true,
        answers:{client_name:'Synthetic Client',date_of_birth:'1990-01-01',adult:true,appointment_date:'2035-01-08',
          service_details:'Shoulder massage',service_review:true,questions:true,voluntary},
        signature:{strokes:[[{x:0.1,y:0.5},{x:0.8,y:0.6}]]}}),
    }));
    assert.equal((await submitManual(false)).status,400);
    const signedManual=await submitManual(true);
    assert.equal(signedManual.status,200,await signedManual.clone().text());
    await local.query('UPDATE appointments SET service_id=$1 WHERE id=$2',[otherService,appointment]);
    assert.equal((await createLink('b',manualId)).status,409);
    await local.query('UPDATE appointments SET service_id=$1 WHERE id=$2',[assignedService,appointment]);
    await updateSettings('a',settings);
    assert.equal((await createLink('b',manualId)).status,409);
    for (const kind of ['HAIR_REQUEST','NAILS_REQUEST','ESTHETICS_REQUEST'] as const) {
      const starter=buildRequestStarter(kind);
      const created=await saveForm(authenticated('/api/request-forms','b',{action:'CREATE',artistId:artist,name:starter.name,requestType:kind,definition:{body:starter.body,fields:starter.fields}}),undefined);
      assert.equal(created.status,201,await created.clone().text());
      const savedId=(await created.json()).id;
      const list=(await (await listForms(authenticated('/api/request-forms','b'),undefined)).json()).forms;
      const newToken=new URL(list.find((item:{id:string})=>item.id===savedId).url).searchParams.get('token')!;
      assert.equal((await post(newToken,randomUUID(),{first_name:'Test',last_name:'Client',phone:'3035550123',details:'Synthetic request'})).status,201);
    }
    const newNotifications=await notificationList('b');
    for (const kind of ['HAIR_REQUEST','NAILS_REQUEST','ESTHETICS_REQUEST']) assert.ok(newNotifications.notifications.some((item:{requestType:string})=>item.requestType===kind));
    assert.equal((await publicForm(new NextRequest(`http://localhost/api/public/request-forms?token=${piercingToken}`))).status,200);
    const requestsPage1=await (await submittedList('a')).json();
    const requestsPage2=await (await submittedList('a','?page=2')).json();
    assert.equal(requestsPage1.requests.length,50);
    assert.equal(requestsPage1.hasMore,true);
    assert.equal(requestsPage2.requests.length,7);
    assert.equal(requestsPage2.hasMore,false);
    assert.equal(new Set([...requestsPage1.requests,...requestsPage2.requests].map((item:{id:string})=>item.id)).size,57);

  } finally {
    if(createdSchema)await local.query(`DROP SCHEMA ${schema} CASCADE`);
    if(createdJournal)await local.query(`DROP SCHEMA ${journalSchema} CASCADE`);
    await local.end();
    rmSync(migrationFolder,{recursive:true,force:true});
    if(previousKey===undefined)delete process.env.COMPLIANCE_ENCRYPTION_KEY;else process.env.COMPLIANCE_ENCRYPTION_KEY=previousKey;
    if(previousFallback===undefined)delete process.env.TWILIO_ENCRYPTION_KEY;else process.env.TWILIO_ENCRYPTION_KEY=previousFallback;
  }
});
