import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {NextRequest} from 'next/server';
export async function runTollFreeChecks({local,request,org,other,owner,artist}:{local:Pool;request:(path:string,who?:string,body?:object)=>NextRequest;org:string;other:string;owner:string;artist:string}){
 const keys=['NEXT_PUBLIC_APP_URL','TWILIO_WEBHOOK_BASE_URL','TWILIO_ENCRYPTION_KEY','TWILIO_PROVISION_MODE','TWILIO_COMPLIANCE_MODE','TWILIO_ACCOUNT_CREATION_ENABLED','TWILIO_ACCOUNT_SID'];const prior=keys.map(key=>process.env[key]);
 process.env.TWILIO_WEBHOOK_BASE_URL='https://example.com';
 process.env.TWILIO_ENCRYPTION_KEY=Buffer.alloc(32,9).toString('base64');process.env.TWILIO_PROVISION_MODE='live';process.env.TWILIO_COMPLIANCE_MODE='live';
 const {encryptSecret}=await import('../../integrations/twilio');
 const account=randomUUID(),tfArtist=randomUUID(),legal=randomUUID(),service=randomUUID(),number=randomUUID();
 const accountSid='AC'+'a'.repeat(32),serviceSid='MG'+'b'.repeat(32),numberSid='PN'+'c'.repeat(32),verificationSid='HH'+'d'.repeat(32);
 await local.query("INSERT INTO artists(id,organization_id,display_name) VALUES($1,$2,'Toll-free artist')",[tfArtist,org]);
 // Account is business-owned; its historical artist differs from this new artist.
 await local.query("INSERT INTO twilio_accounts(id,organization_id,artist_id,account_sid,auth_token_encrypted,status) VALUES($1,$2,$3,$4,$5,'ACTIVE')",[account,org,artist,accountSid,encryptSecret('synthetic-toll-free-token')]);
 await local.query("INSERT INTO legal_customers(id,organization_id,customer_type,legal_name) VALUES($1,$2,'STUDIO','Synthetic Studio LLC')",[legal,org]);
 await local.query("INSERT INTO legal_customer_accounts(organization_id,legal_customer_id,twilio_account_id,verified_by_user_id,verified_at,verification_reference) VALUES($1,$2,$3,$4,now(),'synthetic reviewed binding')",[org,legal,account,owner]);
 await local.query("INSERT INTO twilio_messaging_services(id,organization_id,artist_id,twilio_account_id,service_sid) VALUES($1,$2,$3,$4,$5)",[service,org,tfArtist,account,serviceSid]);
 await local.query("INSERT INTO phone_numbers(id,organization_id,artist_id,twilio_account_id,twilio_phone_number_sid,twilio_messaging_service_sid,phone_number,provider,active,compliance_status) VALUES($1,$2,$3,$4,$5,$6,'+18885550123','twilio',false,'TOLL_FREE_NOT_SUBMITTED')",[number,org,tfArtist,account,numberSid,serviceSid]);
 const previousFetch=globalThis.fetch;let creates=0,foreignResponse=false;let verification:{sid:string;account_sid:string;tollfree_phone_number_sid:string;status:string}|undefined;
 globalThis.fetch=async(input,init)=>{
  const url=String(input);
  if(url.includes('/IncomingPhoneNumbers/'))return Response.json({sid:numberSid,account_sid:foreignResponse?'AC'+'e'.repeat(32):accountSid,phone_number:'+18885550123'});
  if(url.endsWith(`/Services/${serviceSid}/PhoneNumbers?PageSize=100`))return Response.json({phone_numbers:[{sid:numberSid}]});
  if(url.includes('/Tollfree/Verifications?'))return Response.json({verifications:verification?[verification]:[],meta:{next_page_url:null}});
  if(url.endsWith('/Tollfree/Verifications')&&init?.method==='POST'){
   creates++;const body=new URLSearchParams(String(init.body));assert.equal(body.get('BusinessName'),'Synthetic Studio LLC');assert.equal(body.get('TollfreePhoneNumberSid'),numberSid);assert.equal(body.get('ExternalReferenceId'),number);
   verification={sid:verificationSid,account_sid:accountSid,tollfree_phone_number_sid:numberSid,status:'PENDING_REVIEW'};return Response.json(verification,{status:201});
  }
  throw Error('Unexpected provider request '+url);
 };
 try{
  const {GET,POST}=await import('../../../app/api/twilio/toll-free/route');
  const payload={organizationId:org,artistId:tfArtist,action:'SYNC'};
  assert.equal((await POST(request('/api/twilio/toll-free','a',payload),undefined)).status,200);
  assert.equal((await POST(request('/api/twilio/toll-free','d',{...payload,organizationId:other}),undefined)).status,404);
  const details={BusinessName:'Synthetic Studio LLC',BusinessWebsite:'https://studio.example.com',NotificationEmail:'notify@example.test',BusinessStreetAddress:'123 Test Street',BusinessCity:'Denver',BusinessStateProvinceRegion:'CO',BusinessPostalCode:'80201',BusinessCountry:'US',BusinessContactFirstName:'Test',BusinessContactLastName:'Owner',BusinessContactEmail:'test@example.test',BusinessContactPhone:'+13035550123',BusinessRegistrationNumber:'123456789',BusinessRegistrationAuthority:'EIN',BusinessRegistrationCountry:'US',BusinessType:'PRIVATE_PROFIT',UseCaseCategories:['CUSTOMER_CARE'],UseCaseSummary:'This studio responds to opted-in customer appointment questions.',ProductionMessageSample:'Synthetic Studio: Your appointment is confirmed. Reply STOP to opt out.',OptInImageUrls:['https://studio.example.com/consent.jpg'],OptInType:'WEB_FORM',MessageVolume:'1000',PrivacyPolicyUrl:'https://studio.example.com/privacy',TermsAndConditionsUrl:'https://studio.example.com/terms'};
  const submit={...payload,action:'SUBMIT',details,confirmed:true};
  assert.equal((await POST(request('/api/twilio/toll-free','a',{...submit,confirmed:false}),undefined)).status,400);
  const responses=await Promise.all([POST(request('/api/twilio/toll-free','a',submit),undefined),POST(request('/api/twilio/toll-free','a',submit),undefined)]);
  for(const response of responses)assert.equal(response.status,200,response.status!==200?await response.clone().text():'');assert.equal(creates,1,'Concurrent submission must not create duplicates');
  let row=(await local.query('SELECT active,compliance_status FROM phone_numbers WHERE id=$1',[number])).rows[0];assert.equal(row.active,false);
  verification!.status='TWILIO_APPROVED';
  const synced=await POST(request('/api/twilio/toll-free','a',payload),undefined);assert.equal(synced.status,200);assert.equal((await synced.json()).active,true);
  const {assertStudioSmsReady}=await import('../../integrations/studio-sms');
  await assert.rejects(assertStudioSmsReady({organizationId:org,artistId:tfArtist,clientId:randomUUID(),phone:'+13035550123'}),/consent|opted in/,'Verified toll-free must still require client consent, while accepting the reviewed shared business account');
  const tfClient=randomUUID(),tfForm=randomUUID();
  await local.query("INSERT INTO clients(id,organization_id,first_name,phone) VALUES($1,$2,'Consenting synthetic client','+13035550999')",[tfClient,org]);
  await local.query("INSERT INTO artist_consent_forms(id,organization_id,artist_id,slug,disclosure_text) VALUES($1,$2,$3,$4,'Synthetic test consent')",[tfForm,org,tfArtist,'tf-'+tfForm]);
  const {grantVerifiedInboundConsent}=await import('../../consent/server');
  await grantVerifiedInboundConsent({organizationId:org,artistId:tfArtist,clientId:tfClient,consentFormId:tfForm,phone:'+13035550999',consented:true,source:'INBOUND_SMS_CONFIRMATION',sourceUrl:'https://example.com/consent',disclosureText:'Synthetic',disclosureVersion:1,privacyPolicyUrl:'https://example.com/privacy',termsUrl:'https://example.com/terms',externalSubmissionId:'SM_tf_synthetic'});
  await assertStudioSmsReady({organizationId:org,artistId:tfArtist,clientId:tfClient,phone:'+13035550999'});
  const {GET:phoneStatus}=await import('../../../app/api/twilio/status/route');
  const info=await phoneStatus(request('/api/twilio/status?artistId='+tfArtist,'a'),undefined);assert.equal(info.status,200);assert.equal((await info.json()).artists[0].provisioned,true);
  verification!.status='TWILIO_REJECTED';await POST(request('/api/twilio/toll-free','a',payload),undefined);
  row=(await local.query('SELECT active,compliance_status FROM phone_numbers WHERE id=$1',[number])).rows[0];assert.deepEqual(row,{active:false,compliance_status:'TOLL_FREE_REJECTED'});
  foreignResponse=true;assert.equal((await POST(request('/api/twilio/toll-free','a',payload),undefined)).status,409);foreignResponse=false;
  const {syncLiveRegistration}=await import('../../compliance/live-registration');
  await assert.rejects(syncLiveRegistration({organizationId:org} as Parameters<typeof syncLiveRegistration>[0]),/Toll-free numbers use toll-free verification/);
  verification=undefined;const retry=await POST(request('/api/twilio/toll-free','a',submit),undefined);assert.equal(retry.status,409);assert.equal(creates,1,'An uncertain prior intent must require reconciliation');
  const newArtist=randomUUID(),newServiceSid='MG'+'e'.repeat(32),newNumberSid='PN'+'f'.repeat(32);
  await local.query("INSERT INTO artists(id,organization_id,display_name) VALUES($1,$2,'New toll-free signup')",[newArtist,org]);
  let purchases=0;const requests:string[]=[];
  globalThis.fetch=async(input,init)=>{
   const url=String(input);requests.push(url);assert.doesNotMatch(url,/AvailablePhoneNumbers\/US\/Local/);
   if(url==='https://messaging.twilio.com/v1/Services')return Response.json({sid:newServiceSid});
   if(url.includes('/AvailablePhoneNumbers/US/TollFree.json?'))return Response.json({available_phone_numbers:[{phone_number:'+18885550124'}]});
   if(url.endsWith('/IncomingPhoneNumbers.json')){purchases++;assert.equal(new URLSearchParams(String(init?.body)).get('PhoneNumber'),'+18885550124');return Response.json({sid:newNumberSid,phone_number:'+18885550124'});}
   if(url.endsWith(`/Services/${newServiceSid}/PhoneNumbers`))return Response.json({phone_number_sid:newNumberSid});
   if(url.includes('/IncomingPhoneNumbers/'+newNumberSid))return Response.json({sid:newNumberSid,account_sid:accountSid,phone_number:'+18885550124'});
   if(url.endsWith(`/Services/${newServiceSid}/PhoneNumbers?PageSize=100`))return Response.json({phone_numbers:[{sid:newNumberSid}]});
   if(url.includes('/Tollfree/Verifications?'))return Response.json({verifications:verification?[verification]:[],meta:{next_page_url:null}});
   if(url.endsWith('/Tollfree/Verifications')&&init?.method==='POST'){
    assert.equal(new URLSearchParams(String(init.body)).get('TollfreePhoneNumberSid'),newNumberSid);
    assert.equal(new URLSearchParams(String(init.body)).get('BusinessRegistrationNumber'),savedEin);
    creates++;
    verification={sid:verificationSid,account_sid:accountSid,tollfree_phone_number_sid:newNumberSid,status:'PENDING_REVIEW'};
    return Response.json(verification,{status:201});
   }
   throw Error('Unexpected provisioning request');
  };
  const managed={...submit,artistId:newArtist,action:'QUEUE_SHARED'};
  assert.equal((await POST(request('/api/twilio/toll-free','a',{...managed,confirmed:false}),undefined)).status,400);
  await local.query("INSERT INTO artist_consent_forms(organization_id,artist_id,slug,disclosure_text) VALUES($1,$2,$3,'Synthetic consent')",[org,newArtist,'shared-'+newArtist]);
  await local.query("INSERT INTO legal_documents(organization_id,type,status,title,content,effective_date) SELECT $1,kind,'PUBLISHED',kind,'Synthetic policy',current_date FROM unnest(ARRAY['PRIVACY','TERMS']) AS kind",[org]);
  const {encryptComplianceSecret}=await import('../../compliance/secrets');
  const savedEin='843726591';
  await local.query(`INSERT INTO compliance_profiles
    (organization_id,business_name,business_address,contact_email,website_url,business_registration_number_encrypted)
    VALUES($1,'Saved studio','123 Test Street','owner@example.test','https://studio.example.com',$2)
    ON CONFLICT (organization_id) DO UPDATE SET business_registration_number_encrypted=excluded.business_registration_number_encrypted,
    contact_email=excluded.contact_email,business_registration_type='EIN'`,[org,encryptComplianceSecret(savedEin)]);
  const prefill=await GET(request('/api/twilio/toll-free?artistId='+newArtist,'a'),undefined);
  assert.equal(prefill.status,200);
  const draft=await prefill.json();
  assert.equal(draft.fields.BusinessName,'Synthetic Studio LLC');
  assert.equal(draft.fields.NotificationEmail,'owner@example.test');
  assert.equal(draft.hasSavedEin,true);
  assert.match(draft.optInFormUrl,/\/book\//);
  assert.match(draft.fields.PrivacyPolicyUrl,/\/legal\/[^/]+\/privacy$/);
  assert.equal(draft.optInDisclosure,'Synthetic consent');
  assert.ok(!JSON.stringify(draft).includes(savedEin));
  assert.equal((await GET(request('/api/twilio/toll-free?artistId='+newArtist,'d'),undefined)).status,404);
  const savedEinPayload={...managed,details:{...details,BusinessRegistrationNumber:undefined}};
  const replies = await Promise.all([
    POST(request('/api/twilio/toll-free','a',savedEinPayload),undefined),
    POST(request('/api/twilio/toll-free','a',savedEinPayload),undefined),
  ]);
  assert.ok(replies.every(response => [200, 202].includes(response.status)));
  const results = await Promise.all(replies.map(response => response.json()));
  assert.ok(results.some(result => result.setup?.phone_number === '+18885550124'),
    'The request that provisions the number returns it directly');
  const {processStudioSmsSetups,getStudioSmsSetup}=await import('../../compliance/studio-sms-setup.server');
  assert.equal((await getStudioSmsSetup(org))?.status,'PENDING_REVIEW');
  assert.equal(purchases,1);
  assert.equal(creates,2);
  assert.deepEqual((await local.query('SELECT phone_number,active,compliance_status FROM phone_numbers WHERE artist_id=$1',[newArtist])).rows[0],{phone_number:'+18885550124',active:false,compliance_status:'TOLL_FREE_PENDING'});
  const secondArtist=randomUUID();
  await local.query("INSERT INTO artists(id,organization_id,display_name) VALUES($1,$2,'Shared sender teammate')",[secondArtist,org]);
  const {resolveArtistSmsNumber}=await import('../../integrations/studio-sms-routing.server');
  assert.equal(await resolveArtistSmsNumber(org,secondArtist),undefined);
  verification!.status='TWILIO_APPROVED';
  await local.query('UPDATE studio_sms_setups SET next_check_at=now() WHERE organization_id=$1',[org]);
  assert.equal(await processStudioSmsSetups(),1);
  assert.equal((await getStudioSmsSetup(org))?.status,'APPROVED');
  assert.equal((await resolveArtistSmsNumber(org,secondArtist))?.phoneNumber,'+18885550124');
  assert.equal(await resolveArtistSmsNumber(other,secondArtist),undefined);
  const {sharedSmsConversationArtists}=await import('../../integrations/studio-sms-routing.server');
  assert.deepEqual(await sharedSmsConversationArtists(org,tfClient,'+18885550124'),[]);
  const [firstThread]=(await local.query("INSERT INTO conversations(organization_id,artist_id,client_id,channel) VALUES($1,$2,$3,'SMS') RETURNING id",[org,secondArtist,tfClient])).rows;
  await local.query("INSERT INTO messages(conversation_id,sender_type,role,content,external_message_id,metadata) VALUES($1,'ARTIST','assistant','Synthetic reply',$2,jsonb_build_object('studioPhone',$3::text))",[firstThread.id,'SM-shared-test','+18885550124']);
  assert.deepEqual(await sharedSmsConversationArtists(org,tfClient,'+18885550124'),[secondArtist]);
  assert.deepEqual(await sharedSmsConversationArtists(other,tfClient,'+18885550124'),[]);
  const [secondThread]=(await local.query("INSERT INTO conversations(organization_id,artist_id,client_id,channel) VALUES($1,$2,$3,'SMS') RETURNING id",[org,newArtist,tfClient])).rows;
  await local.query("INSERT INTO messages(conversation_id,sender_type,role,content,external_message_id,metadata) VALUES($1,'ARTIST','assistant','Synthetic reply',$2,jsonb_build_object('studioPhone',$3::text))",[secondThread.id,'SM-shared-test-two','+18885550124']);
  assert.deepEqual(new Set(await sharedSmsConversationArtists(org,tfClient,'+18885550124')),new Set([secondArtist,newArtist]));
  assert.equal(purchases,1);
  assert.equal(creates,2);
  const {POST:provision}=await import('../../../app/api/twilio/provision/route');
  const provisionInput={organizationId:org,artistId:newArtist};
  const callCount=requests.length;
  assert.equal((await provision(request('/api/twilio/provision','a',provisionInput),undefined)).status,409);
  assert.equal(requests.length,callCount);
  assert.equal((await provision(request('/api/twilio/provision','a',{...provisionInput,areaCode:'303'}),undefined)).status,409);
  const freshOrg=randomUUID(),freshOwner=randomUUID(),freshArtist=randomUUID();
  const freshAccount='AC'+'7'.repeat(32),freshService='MG'+'7'.repeat(32),freshNumber='PN'+'7'.repeat(32);
  await local.query("INSERT INTO organizations(id,name,slug) VALUES($1::uuid,'Fresh studio',$1::text)",[freshOrg]);
  await local.query("INSERT INTO users(id,organization_id,name,email,role) VALUES($1,$2,'Fresh owner','fresh-sms@example.test','OWNER')",[freshOwner,freshOrg]);
  await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[freshOwner]);
  await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update('e'.repeat(64)).digest('hex'),freshOwner]);
  await local.query("INSERT INTO artists(id,organization_id,user_id,display_name) VALUES($1,$2,$3,'Fresh artist')",[freshArtist,freshOrg,freshOwner]);
  process.env.TWILIO_ACCOUNT_CREATION_ENABLED='true';
  process.env.TWILIO_ACCOUNT_SID='AC'+'9'.repeat(32);
  let accountCreates=0,freshPurchases=0,freshVerifications=0,freshLookups=0;
  const freshVerification = {sid:"HH"+"7".repeat(32),account_sid:freshAccount,tollfree_phone_number_sid:freshNumber,status:"PENDING_REVIEW"};
  globalThis.fetch=async(input,init)=>{
   const url=String(input);
   if(url.endsWith('/2010-04-01/Accounts.json')&&init?.method==='POST'){
    accountCreates++;assert.equal(new URLSearchParams(String(init.body)).get('FriendlyName'),'Maia Fresh Legal Studio');
    return Response.json({sid:freshAccount,auth_token:'synthetic-subaccount-token'});
   }
   if(url==='https://messaging.twilio.com/v1/Services')return Response.json({sid:freshService});
   if(url.includes('/AvailablePhoneNumbers/US/TollFree.json?'))return Response.json({available_phone_numbers:[{phone_number:'+18885550125'}]});
   if(url.endsWith('/IncomingPhoneNumbers.json')){freshPurchases++;return Response.json({sid:freshNumber,phone_number:'+18885550125'});}
   if(url.endsWith(`/Services/${freshService}/PhoneNumbers`))return Response.json({phone_number_sid:freshNumber});
   if(url.includes('/IncomingPhoneNumbers/'+freshNumber))return Response.json({sid:freshNumber,account_sid:freshAccount,phone_number:'+18885550125'});
   if(url.endsWith(`/Services/${freshService}/PhoneNumbers?PageSize=100`))return Response.json({phone_numbers:[{sid:freshNumber}]});
   if(url.includes('/Tollfree/Verifications?')){
    assert.equal(new URL(url).searchParams.get('PageSize'),'50');
    freshLookups++;
    if(freshLookups===1)return Response.json({message:'Temporarily unavailable'},{status:503});
    return Response.json({verifications:freshVerifications ? [freshVerification] : [],meta:{next_page_url:null}});
   }
   if(url.endsWith('/Tollfree/Verifications')&&init?.method==='POST'){
    const fields=new URLSearchParams(String(init.body));
    assert.equal(fields.get('BusinessType'),'SOLE_PROPRIETOR');
    assert.equal(fields.get('BusinessName'),'Fresh Legal Studio');
    for (const key of ['BusinessStreetAddress','BusinessCity','BusinessStateProvinceRegion','BusinessPostalCode','BusinessCountry','BusinessContactFirstName','BusinessContactLastName','BusinessContactEmail'] as const) {
      assert.equal(fields.get(key),details[key],key);
    }
    assert.equal(fields.get('OptInType'),'WEB_FORM');
    for (const key of ['BusinessRegistrationNumber','BusinessRegistrationAuthority','BusinessRegistrationCountry']) assert.equal(fields.has(key),false,key);
    assert.equal(fields.get('BusinessWebsite'),`https://maia.example.com/a/${freshOrg}`);
    assert.equal(fields.get('BusinessContactPhone'),'+13035550123');
    assert.equal(fields.get('MessageVolume'),'100');
    const {studioPolicyUrls}=await import('../../compliance/studio-policy-urls');
    const paths=studioPolicyUrls(freshOrg,'https://maia.example.com');
    assert.equal(fields.get('PrivacyPolicyUrl'),paths.privacy);
    assert.equal(fields.get('TermsAndConditionsUrl'),paths.terms);
    assert.match(fields.get('OptInImageUrls') || '', /\/book\//);
    freshVerifications++;return Response.json({message:'Response lost after acceptance'},{status:503});
   }
   throw Error('Unexpected fresh studio request '+url);
  };
  const freshPayload={...managed,organizationId:freshOrg,artistId:freshArtist,customerType:'INDEPENDENT_BUSINESS',details:{...details,BusinessName:'Fresh Legal Studio'}};
  assert.equal((await POST(request('/api/twilio/toll-free','e',{...freshPayload,confirmed:false}),undefined)).status,400);
  process.env.NEXT_PUBLIC_APP_URL='https://maia.example.com';
  await local.query(`INSERT INTO studio_locations(organization_id,name,is_primary,address_line_1,city,region,postal_code,phone,timezone)
    VALUES($1,'Main studio',true,'123 Test Street','Denver','CO','80201','(303) 555-0199','America/Denver')`,[freshOrg]);
  // The signup route stores the normalized number privately in this profile.
  await local.query(`INSERT INTO compliance_profiles (organization_id,business_name,business_address,contact_email,website_url,contact_phone)
    VALUES($1,'Fresh studio','',$2,'',$3)`,[freshOrg,details.BusinessContactEmail,details.BusinessContactPhone]);
  const preflightUrl='/api/twilio/toll-free?artistId='+freshArtist;
  const freshPrefill = await (await GET(request(preflightUrl,'e'),undefined)).json();
  assert.equal(freshPrefill.hostedVerificationAvailable,false);
  assert.deepEqual([freshPrefill.fields.BusinessStreetAddress,freshPrefill.fields.BusinessCity,freshPrefill.fields.BusinessStateProvinceRegion,
    freshPrefill.fields.BusinessPostalCode,freshPrefill.fields.BusinessContactPhone],
    ['123 Test Street','Denver','CO','80201','+13035550123']);
  const profile = {organizationId:freshOrg,businessName:'Fresh Legal Studio',businessAddress:'123 Test Street, Denver, CO, 80201',contactEmail:details.BusinessContactEmail,websiteUrl:`https://maia.example.com/a/${freshOrg}`,hasWebsite:true,smsEnabled:true};
  const {POST: draftPolicies}=await import('../../../app/api/compliance/documents/route');
  const {POST: saveProfile}=await import('../../../app/api/compliance/setup/route');
  const {POST: publishPolicies}=await import('../../../app/api/compliance/publish/route');
  const drafted=await draftPolicies(request('/api/compliance/documents','e',profile),undefined);
  assert.equal(drafted.status,200);
  const {documents}=await drafted.json();
  assert.deepEqual(documents.map((doc:{status:string})=>doc.status),['DRAFT','DRAFT']);
  assert.deepEqual([accountCreates,freshPurchases,freshVerifications],[0,0,0]);
  assert.equal((await saveProfile(request('/api/compliance/setup','e',profile),undefined)).status,200);
  assert.equal((await publishPolicies(request('/api/compliance/publish','e',{organizationId:freshOrg,documents,acceptLegalPages:true}),undefined)).status,200);
  assert.equal((await local.query("SELECT count(*)::int AS count FROM legal_documents WHERE organization_id=$1 AND status='PUBLISHED'",[freshOrg])).rows[0].count,2);
  assert.equal((await (await GET(request(preflightUrl,'e'),undefined)).json()).hostedVerificationAvailable,true);
  const {tollFreeReservation}=await import('../../compliance/toll-free-reservation');
  const {shape}=tollFreeReservation;
  const reservePayload={action:'RESERVE_NUMBER',organizationId:freshOrg,artistId:freshArtist,confirmed:true,autoSubmitVolume:'100',
   details:{...Object.fromEntries(Object.keys(shape).map(key=>[key,freshPayload.details[key as keyof typeof freshPayload.details]])), BusinessType:'SOLE_PROPRIETOR'}};
  const {tollFreeInput}=await import('../../compliance/toll-free-input');
  assert.equal(tollFreeInput.safeParse({...freshPayload.details,BusinessRegistrationNumber:undefined}).success,false);

  assert.equal((await POST(request('/api/twilio/toll-free','e',{...reservePayload,confirmed:false}),undefined)).status,400);
  const freshReplies = await Promise.all([
   POST(request('/api/twilio/toll-free','e',reservePayload),undefined),
   POST(request('/api/twilio/toll-free','e',reservePayload),undefined),
  ]);
  assert.ok(freshReplies.every(response => [200, 202].includes(response.status)));
  assert.ok((await Promise.all(freshReplies.map(response => response.json())))
   .some(result => result.setup?.phone_number === '+18885550125'));
  assert.deepEqual([accountCreates,freshPurchases,freshVerifications],[1,1,0]);
  const stored = (await local.query('SELECT status,details_encrypted,next_check_at > now() AS delayed FROM studio_sms_setups WHERE organization_id=$1',[freshOrg])).rows[0];
  assert.equal(stored.status,'QUEUED');
  assert.equal(stored.delayed,true);
  assert.ok(stored.details_encrypted);
  await local.query('UPDATE studio_sms_setups SET next_check_at=now() WHERE organization_id=$1',[freshOrg]);
  await Promise.all([processStudioSmsSetups(freshOrg),processStudioSmsSetups(freshOrg)]);
  assert.equal((await getStudioSmsSetup(freshOrg))?.status,'QUEUED');
  assert.equal(freshVerifications,1);
  await local.query('UPDATE studio_sms_setups SET next_check_at=now() WHERE organization_id=$1',[freshOrg]);
  await processStudioSmsSetups(freshOrg);
  assert.equal((await getStudioSmsSetup(freshOrg))?.status,'PENDING_REVIEW');
  assert.equal((await local.query('SELECT active FROM phone_numbers WHERE organization_id=$1',[freshOrg])).rows[0].active,false);
  assert.deepEqual([accountCreates,freshPurchases,freshVerifications],[1,1,1]);
  await local.query("UPDATE studio_sms_setups SET status='ACTION_REQUIRED' WHERE organization_id=$1",[freshOrg]);
  freshVerification.status='IN_REVIEW';
  const reconciled=await POST(request('/api/twilio/toll-free','e',{organizationId:freshOrg,artistId:freshArtist,action:'SYNC'}),undefined);
  assert.equal(reconciled.status,200);
  assert.equal((await getStudioSmsSetup(freshOrg))?.status,'PENDING_REVIEW');
  assert.deepEqual([accountCreates,freshPurchases,freshVerifications],[1,1,1]);
 }finally{globalThis.fetch=previousFetch;keys.forEach((key,i)=>{if(prior[i]===undefined)delete process.env[key];else process.env[key]=prior[i];});}
}
