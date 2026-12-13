import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash,createHmac} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {NextRequest} from 'next/server';
import {pool} from '@/packages/db/src';
import {encryptComplianceSecret} from '@/packages/compliance/secrets';
import {squareInvoiceScopes,squareKey,safeSquareInvoiceUrl} from './square-finance';
import {POST as settingsPOST} from '@/app/api/payments/artists/route';
import {GET as connectGET} from '@/app/api/payments/artists/square/connect/route';
import {GET as callbackGET} from '@/app/api/integrations/square/callback/route';
import {POST as invoicesPOST} from '@/app/api/invoices/route';
import {GET as previewGET} from '@/app/api/invoices/preview/route';
import {POST as webhookPOST} from '@/app/api/payments/square/webhook/route';
import {syncSquareInvoice} from '@/packages/invoices/square.server';
import {publicInvoiceShare} from '@/packages/invoices/share.server';
import {createInvoiceShareUrl,readInvoiceShareToken} from '@/packages/invoices/share-token.server';
import {refundSquareDeposit} from './square-deposits.server';
import {db} from '@/packages/db/src';
import {studioInvoices} from '@/packages/db/src/schema';
import {eq} from 'drizzle-orm';
const container=process.env.MAIA_SQUARE_AUDIT_TEST_CONTAINER;
const testEnvironment=process.env.MAIA_PROCESSOR_TEST_ENVIRONMENT==='production'?'production':'sandbox';
const testHost=testEnvironment==='production'?'connect.squareup.com':'connect.squareupsandbox.com';
const invoiceHost=testEnvironment==='production'?'app.squareup.com':'app.squareupsandbox.com';
test('artist processors, invoice lifecycle, historical routing and refunds remain tenant-bound',{skip:!container},async t=>{
 assert.match(container!,/^[a-f0-9]{64}$/);assert.equal(execFileSync('docker',['inspect','--format','{{index .Config.Labels "maia-purpose"}}',container!],{encoding:'utf8'}).trim(),'square-audit-integration');
 const port=execFileSync('docker',['port',container!,'5432/tcp'],{encoding:'utf8'}).trim();assert.match(port,/^127\.0\.0\.1:\d+$/);
 const config={host:'127.0.0.1',port:Number(port.split(':')[1]),user:'postgres',password:'synthetic-local-only'};
 const database='artist_payments_'+randomUUID().replaceAll('-','');const admin=new Pool({...config,database:'postgres'});await admin.query(`CREATE DATABASE ${database}`);const local=new Pool({...config,database});
 const values={MAIA_ARTIST_PAYMENT_PROCESSORS_ENABLED:'true',MAIA_SQUARE_PAYMENTS_SANDBOX_ENABLED:'true',MAIA_SQUARE_PAYMENTS_ENABLED:'true',SQUARE_REDIRECT_URI:'https://sandbox.example/api/integrations/square/callback',SQUARE_ENVIRONMENT:testEnvironment,SQUARE_APPLICATION_ID:testEnvironment==='production'?'sq0idp-synthetic':'sandbox-synthetic',SQUARE_APPLICATION_SECRET:'synthetic',COMPLIANCE_ENCRYPTION_KEY:randomBytes(32).toString('base64'),NEXT_PUBLIC_APP_URL:'https://sandbox.example',MAIA_INVOICE_PUBLIC_URL:'https://invoices.example',SQUARE_WEBHOOK_NOTIFICATION_URL:'https://sandbox.example/api/payments/square/webhook',SQUARE_WEBHOOK_SIGNATURE_KEY:'synthetic',MAIA_COUNTER_CARD_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_synthetic',STRIPE_COUNTER_WEBHOOK_SECRET:'whsec_synthetic'};
 const previous=Object.keys(values).map(k=>process.env[k]);Object.assign(process.env,values);
 try{
  // Apply the actual incremental migration to the prior schema, preserving legacy Stripe rows.
  await local.query(execFileSync('git',['show','a746126:packages/db/staging/schema.sql'],{encoding:'utf8'}));
  await local.query(readFileSync('packages/db/drizzle/0043_teammate_deactivation.sql','utf8'));
  await local.query(readFileSync('packages/db/drizzle/0046_studio_email_verification.sql','utf8'));
  const org=randomUUID(),foreign=randomUUID(),owner=randomUUID(),staff=randomUUID(),otherOwner=randomUUID(),artist=randomUUID(),secondArtist=randomUUID(),foreignArtist=randomUUID();
  await local.query("INSERT INTO organizations(id,name,slug) VALUES($1,'Synthetic owner','first'),($2,'Foreign owner','second')",[org,foreign]);
  await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,'owner@example.test','Owner','OWNER'),($3,$2,'artist@example.test','Staff','ARTIST'),($4,$5,'foreign@example.test','Foreign','OWNER')",[owner,org,staff,otherOwner,foreign]);
  await local.query("INSERT INTO artists(id,organization_id,user_id,display_name) VALUES($1,$2,$3,'First'),($4,$2,$5,'Second'),($6,$7,$8,'Foreign')",[artist,org,owner,secondArtist,staff,foreignArtist,foreign,otherOwner]);
  const oldInvoice=randomUUID();await local.query("INSERT INTO studio_invoices(id,organization_id,artist_id,created_by_user_id,request_id,client_name,client_email,lines,total_cents) VALUES($1,$2,$3,$4,$5,'Legacy','', '[]',100)",[oldInvoice,org,artist,owner,randomUUID()]);
  await local.query(readFileSync('packages/db/drizzle/0042_artist_payment_processors.sql','utf8'));
  assert.equal((await local.query('SELECT payment_processor FROM studio_invoices WHERE id=$1',[oldInvoice])).rows[0].payment_processor,'STRIPE');
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  const tokens=new Map<string,string>();
  for(const [id,name] of [[owner,'owner'],[staff,'staff'],[otherOwner,'foreign']]){const token=randomBytes(32).toString('hex');tokens.set(name,token);await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic-unusable')",[id]);await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),id]);}
  const req=(path:string,body?:unknown,who='owner')=>new NextRequest('https://sandbox.example'+path,{method:body?'POST':'GET',headers:{cookie:'inkflow_session='+tokens.get(who),origin:'https://sandbox.example',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const call=async(action:string,invoiceId:string,who='owner',extra={})=>invoicesPOST(req('/api/invoices',{action,invoiceId,...extra},who),undefined);
  let merchant='merchant',missingScope=false,oauthRefresh=false,failPublish=true,failRefund=true,foreignTotal=false,refundPending=false;
  const orders=new Map<string,any>(),remotes=new Map<string,any>(),customers=new Map<string,string>(),refunds=new Map<string,any>(),operation=new Map<string,any>();
  let payment:any=null,oauthCalls=0,refundCalls=0;
  t.mock.method(globalThis,'fetch',async(input:any,init:any)=>{
   const u=new URL(String(input));assert.equal(u.origin,'https://'+testHost);const p=u.pathname;const b=init?.body?JSON.parse(String(init.body)):{};
   if(p==='/oauth2/token') {oauthCalls++;return Response.json({token_type:'bearer',access_token:'new-token',refresh_token:'new-refresh',expires_at:new Date(Date.now()+3600000).toISOString(),merchant_id:merchant});}
   if(p==='/oauth2/token/status')return Response.json({merchant_id:merchant,scopes:missingScope?squareInvoiceScopes.filter(s=>s!=='INVOICES_WRITE'):squareInvoiceScopes});
   if(p==='/v2/locations')return Response.json({locations:[{id:'loc',name:'Synthetic',status:'ACTIVE',timezone:'America/Denver'}]});
   if(p==='/v2/customers') {if(!customers.has(b.idempotency_key))customers.set(b.idempotency_key,'customer-'+customers.size);return Response.json({customer:{id:customers.get(b.idempotency_key)}});}
   if(p.startsWith('/v2/customers/')&&init?.method==='PUT')return Response.json({customer:{id:p.split('/').at(-1),...b}});
   if(p==='/v2/orders'&&init?.method==='POST'){if(!operation.has(b.idempotency_key)){const id='order-'+orders.size;const total=b.order.line_items.reduce((n:number,l:any)=>n+Number(l.quantity)*l.base_price_money.amount,0);const o={...b.order,id,total_money:{amount:total,currency:'USD'},tenders:[]};orders.set(id,o);operation.set(b.idempotency_key,o);}return Response.json({order:operation.get(b.idempotency_key)});}
   if(p.startsWith('/v2/orders/')){const o=structuredClone(orders.get(decodeURIComponent(p.split('/').at(-1)!)));if(foreignTotal)o.total_money.amount++;return Response.json({order:o});}
   if(p==='/v2/invoices'&&init?.method==='POST'){assert.equal(b.invoice.delivery_method,'SHARE_MANUALLY');assert.equal(b.invoice.payment_requests[0].automatic_payment_source,'NONE');if(!operation.has(b.idempotency_key)){const order=orders.get(b.invoice.order_id),id='inv-'+remotes.size;const invoice={...b.invoice,id,version:1,status:'DRAFT',payment_requests:[{...b.invoice.payment_requests[0],computed_amount_money:order.total_money,total_completed_amount_money:{amount:0,currency:'USD'}}]};remotes.set(id,invoice);operation.set(b.idempotency_key,invoice);}return Response.json({invoice:operation.get(b.idempotency_key)});}
   if(p.endsWith('/publish')){const i=remotes.get(p.split('/')[3]);i.status='UNPAID';i.public_url='https://'+invoiceHost+'/pay-invoice/'+i.id;i.version++;if(failPublish){failPublish=false;throw Error('Synthetic publish timeout after provider accepted');}return Response.json({invoice:i});}
   if(p.endsWith('/cancel')){const i=remotes.get(p.split('/')[3]);i.status='CANCELED';i.version++;return Response.json({invoice:i});}
   if(p.startsWith('/v2/invoices/'))return Response.json({invoice:remotes.get(p.split('/')[3])});
   if(p.startsWith('/v2/payments/'))return Response.json({payment});
   if(p==='/v2/refunds'){
    assert.ok(b.idempotency_key.length<=45);refundCalls++;
    if(!refunds.has(b.idempotency_key)){const r={id:'refund-'+refunds.size,payment_id:b.payment_id,amount_money:b.amount_money,status:refundPending?'PENDING':'COMPLETED',location_id:'loc'};refunds.set(b.idempotency_key,r);if(!refundPending)payment.refunded_money={amount:b.amount_money.amount,currency:'USD'};}
    const r=refunds.get(b.idempotency_key);if(failRefund){failRefund=false;throw Error('Synthetic refund timeout after provider accepted');}return Response.json({refund:r});
   }
   if(p.startsWith('/v2/refunds/'))return Response.json({refund:[...refunds.values()].find(r=>r.id===p.split('/').at(-1))});
   throw Error('Unexpected mocked provider request '+p);
  });
  const legacyCalendar=randomUUID();await local.query("INSERT INTO scheduling_connections(id,organization_id,artist_id,provider,external_account_id,access_token_encrypted,status,square_environment) VALUES($1,$2,$3,'SQUARE','calendar-merchant','untouched','CONNECTED',$4)",[legacyCalendar,org,artist,testEnvironment]);
  await t.test('owner-only payment OAuth purpose cannot replay or alter calendar credentials',async()=>{
   assert.equal((await connectGET(req('/api/payments/artists/square/connect?artistId='+artist,undefined,'staff'),undefined)).status,403);
   assert.equal((await connectGET(req('/api/payments/artists/square/connect?artistId='+foreignArtist),undefined)).status,404);
   const alias=new NextRequest('https://alias.example/api/payments/artists/square/connect?artistId='+artist,{headers:{cookie:'inkflow_session='+tokens.get('owner')}});const redirected=await connectGET(alias,undefined);assert.equal(new URL(redirected.headers.get('location')!).origin,'https://sandbox.example');assert.equal(new URL(redirected.headers.get('location')!).pathname,'/settings/payments');
   const proxied=new NextRequest('http://localhost:10000/api/payments/artists/square/connect?artistId='+artist,{headers:{host:'sandbox.example',cookie:'inkflow_session='+tokens.get('owner')}});const proxyResult=await connectGET(proxied,undefined);assert.equal(new URL(proxyResult.headers.get('location')!).host,testHost);assert.equal(new URL(proxyResult.headers.get('location')!).searchParams.get('redirect_uri'),'https://sandbox.example/api/integrations/square/callback');
   const result=await connectGET(req('/api/payments/artists/square/connect?artistId='+artist),undefined);assert.equal(result.status,307);const url=new URL(result.headers.get('location')!);assert.ok(url.searchParams.get('scope')?.includes('INVOICES_WRITE'));assert.ok(!url.searchParams.get('scope')?.includes('APPOINTMENTS_WRITE'));
   const raw=url.searchParams.get('state')!;const callback='/api/integrations/square/callback?code=synthetic&state='+raw;
   assert.match((await callbackGET(req(callback),undefined)).headers.get('location')!,/squarePayments=connected/);
   assert.match((await callbackGET(req(callback),undefined)).headers.get('location')!,/invalid-state/);
   const old=(await local.query('SELECT access_token_encrypted,external_account_id FROM scheduling_connections WHERE id=$1',[legacyCalendar])).rows[0];assert.equal(old.access_token_encrypted,'untouched');assert.equal(old.external_account_id,'calendar-merchant');
  });
  const c=(await local.query('SELECT * FROM square_payment_connections WHERE organization_id=$1 AND artist_id=$2',[org,artist])).rows[0];
  await t.test('selection checks ownership, merchant locations, and tenant FK constraints',async()=>{
   assert.equal((await settingsPOST(req('/api/payments/artists',{artistId:artist,processor:'SQUARE',connectionId:c.id,locationId:'foreign'},'staff'),undefined)).status,403);
   assert.equal((await settingsPOST(req('/api/payments/artists',{artistId:foreignArtist,processor:'SQUARE',connectionId:c.id,locationId:'loc'}),undefined)).status,404);
   assert.equal((await settingsPOST(req('/api/payments/artists',{artistId:artist,processor:'SQUARE',connectionId:c.id,locationId:'foreign'}),undefined)).status,409);
   assert.equal((await settingsPOST(req('/api/payments/artists',{artistId:artist,processor:'SQUARE',connectionId:c.id,locationId:'loc'}),undefined)).status,200);
   await assert.rejects(local.query('INSERT INTO artist_payment_settings(organization_id,artist_id,processor,square_connection_id) VALUES($1,$2,\'SQUARE\',$3)',[foreign,foreignArtist,c.id]),e=>(e as any).code==='23503');
  });
  let issued:any;
  await t.test('invoice creation snapshots routing and publish timeout retries the same remote objects',async()=>{
   const body={action:'CREATE',requestId:randomUUID(),artistId:artist,clientName:'Synthetic Client',clientEmail:'synthetic@example.test',dueDays:1,note:'Synthetic only',lines:[{name:'Synthetic service',quantity:1,unitCents:100}]};
   const created=await invoicesPOST(req('/api/invoices',body),undefined);assert.equal(created.status,201);const draft=(await created.json()).invoice;assert.equal(draft.paymentProcessor,'SQUARE');
   const first=await call('ISSUE',draft.id);assert.equal(first.status,409);assert.equal((await first.json()).invoice.status,'ISSUING');
   const retry=await call('ISSUE',draft.id);assert.equal(retry.status,200);issued=(await retry.json()).invoice;assert.equal(issued.status,'OPEN');assert.equal(customers.size,1);assert.equal(orders.size,1);assert.equal(remotes.size,1);
   assert.equal((await invoicesPOST(req('/api/invoices',body),undefined)).status,200);
   const share=createInvoiceShareUrl(issued);assert.ok(readInvoiceShareToken(share.split('/').at(-1)!));assert.equal((await publicInvoiceShare(share.split('/').at(-1)!))?.processor,'SQUARE');
   const pdf=await previewGET(req('/api/invoices/preview?invoiceId='+issued.id),undefined);assert.equal(pdf.status,200);assert.equal(pdf.headers.get('content-type'),'application/pdf');
  });
  await t.test('inbox invoice preview and preparation isolate tenants, use service price and never send or charge',async()=>{
   const {POST:inboxInvoice}=await import('@/app/api/inbox/[id]/invoice/route');
   const client=randomUUID(),conversation=randomUUID(),service=randomUUID();
   await local.query("INSERT INTO clients(id,organization_id,first_name,email) VALUES($1,$2,'Invoice review','review@example.test')",[client,org]);
   await local.query("INSERT INTO conversations(id,organization_id,artist_id,client_id,channel,status,ai_enabled,ai_reply_mode) VALUES($1,$2,$3,$4,'SMS','OPEN',false,'DRAFT')",[conversation,org,artist,client]);
   await local.query("INSERT INTO services(id,organization_id,artist_id,name,service_type,pricing_type,duration_minutes,base_price_cents,deposit_type) VALUES($1,$2,$3,'Review service','TATTOO','FIXED',60,100,'NONE')",[service,org,artist]);
   const invoke=(body:unknown,who='owner')=>inboxInvoice(req('/api/inbox/'+conversation+'/invoice',body,who),{params:Promise.resolve({id:conversation})});
   const body={action:'PREVIEW',serviceId:service};
   assert.equal((await invoke(body,'foreign')).status,404);
   assert.equal((await invoke({...body,serviceId:randomUUID()})).status,404);
   const preview=await invoke(body);assert.equal(preview.status,200);const terms=await preview.json();assert.equal(terms.amountCents,100);assert.equal(terms.depositRequired,false);
   assert.equal((await invoke({...body,action:'PREPARE',fingerprint:'stale'})).status,409);
   const prepare={...body,action:'PREPARE',fingerprint:terms.fingerprint};
   const first=await invoke(prepare);assert.equal(first.status,200,JSON.stringify(await first.clone().json()));const drafted=await first.json();assert.match(drafted.reply,/\$1.00/);assert.match(drafted.paymentUrl,/\/i\//);
   const retry=await invoke(prepare);assert.equal(retry.status,200);assert.equal((await retry.json()).invoiceId,drafted.invoiceId);
   const saved=(await local.query('SELECT status,sms_status,email_status,total_cents FROM studio_invoices WHERE id=$1',[drafted.invoiceId])).rows[0];assert.equal(saved.status,'OPEN');assert.equal(saved.sms_status,'NOT_SENT');assert.equal(saved.email_status,'NOT_SENT');assert.equal(saved.total_cents,100);
   assert.equal((await local.query('SELECT count(*)::int n FROM messages WHERE conversation_id=$1',[conversation])).rows[0].n,0);
   assert.equal((await local.query('SELECT count(*)::int n FROM appointments WHERE conversation_id=$1',[conversation])).rows[0].n,0);
   await local.query("UPDATE services SET deposit_type='FIXED',deposit_amount_cents=50 WHERE id=$1",[service]);
   const blocked=await invoke(body);assert.equal(blocked.status,409);assert.match((await blocked.json()).error,/Approve the client-selected date/);
   assert.equal((await invoke(prepare)).status,409);
   const appointment=randomUUID(),revision=randomUUID();
   await local.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,conversation_id,service_id,starts_at,ends_at,status,price_cents,deposit_cents,deposit_status,payment_provider,scheduling_provider) VALUES($1,$2,$3,$4,$5,$6,'2035-01-09T19:00:00Z','2035-01-09T20:00:00Z','PAYMENT_PENDING',100,50,'PENDING','SQUARE','INTERNAL')",[appointment,org,artist,client,conversation,service]);
   await local.query("INSERT INTO conversation_events(organization_id,conversation_id,action,details) VALUES($1,$2,'QUOTE_ACCEPTED',$3)",[org,conversation,JSON.stringify({revisionId:revision,serviceId:service,priceCents:100,durationMinutes:60,appointmentId:appointment,bookingId:appointment,startsAt:'2035-01-09T19:00:00Z',endsAt:'2035-01-09T20:00:00Z'})]);
   await local.query("INSERT INTO payments(organization_id,appointment_id,provider,square_connection_id,square_merchant_id,square_location_id,square_environment,provider_checkout_session_id,provider_checkout_link_id,checkout_url,amount_cents,status) VALUES($1,$2,'square',$3,'merchant','loc',$4,'existing-deposit-order','existing-deposit-link',$5,50,'PENDING')",[org,appointment,c.id,testEnvironment,'https://'+invoiceHost+'/existing-deposit']);
   const depositReview=await invoke(body);assert.equal(depositReview.status,200);const depositTerms=await depositReview.json();assert.equal(depositTerms.amountCents,50);
   const countBefore=(await local.query('SELECT count(*)::int n FROM studio_invoices')).rows[0].n;
   const depositResponse=await invoke({...body,action:'PREPARE',fingerprint:depositTerms.fingerprint});assert.equal(depositResponse.status,200,JSON.stringify(await depositResponse.clone().json()));const depositDraft=await depositResponse.json();assert.equal(depositDraft.reusedBookingPayment,true);assert.match(depositDraft.reply,/deposit is required to confirm/);
   assert.equal((await local.query('SELECT count(*)::int n FROM studio_invoices')).rows[0].n,countBefore);
   assert.equal((await local.query('SELECT status,deposit_status FROM appointments WHERE id=$1',[appointment])).rows[0].status,'PAYMENT_PENDING');
   assert.equal((await local.query('SELECT count(*)::int n FROM messages WHERE conversation_id=$1',[conversation])).rows[0].n,0);
  });
  await t.test('Square SMS uses compact branded share page with tenant logo and never contacts Twilio',async()=>{
   const client=randomUUID(),logo=randomUUID();
   const bytes=await (await import('sharp')).default({create:{width:32,height:16,channels:3,background:'#bdb5a7'}}).png().toBuffer();
   await local.query("INSERT INTO clients(id,organization_id,first_name,phone) VALUES($1,$2,'Synthetic SMS client','+15555550101')",[client,org]);
   await local.query("UPDATE organizations SET public_name='Embellished Studios' WHERE id=$1",[org]);
   await local.query("INSERT INTO studio_logo_assets(id,organization_id,data,byte_length,sha256) VALUES($1,$2,$3,$4,$5)",[logo,org,bytes.toString('base64'),bytes.length,createHash('sha256').update(bytes).digest('hex')]);
   await local.query('UPDATE studio_invoices SET client_id=$1 WHERE id=$2',[client,issued.id]);
   await local.query("INSERT INTO phone_numbers(organization_id,artist_id,phone_number,provider,compliance_status) VALUES($1,$2,'+15555550100','twilio','APPROVED')",[org,artist]);
   const oldSid=process.env.TWILIO_ACCOUNT_SID,oldToken=process.env.TWILIO_AUTH_TOKEN;
   process.env.TWILIO_ACCOUNT_SID='AC_synthetic';process.env.TWILIO_AUTH_TOKEN='synthetic';
   try{
    const [row]=await db.select().from(studioInvoices).where(eq(studioInvoices.id,issued.id));
    const {recordInvoiceSmsPermission}=await import('@/packages/invoices/sms-permission.server');
    await recordInvoiceSmsPermission(row,owner,{phone:'+15555550101',method:'IN_PERSON',confirmed:true});
    const {sendInvoiceSms}=await import('@/packages/invoices/sms.server');
    let calls=0,body='';const delivery=(await syncSquareInvoice(row)).delivery;
    const sender:any=async(input:any)=>{calls++;body=input.body;assert.equal(input.organizationId,org);assert.equal(input.artistId,artist);return {sid:'SM_synthetic_square',status:'queued',studioPhone:'+15555550100'};};
    await sendInvoiceSms(row,sender,delivery);assert.equal(calls,1);
    assert.match(body,/^Embellished Studios: Your invoice/);assert.equal((body.match(/https?:\/\//g)||[]).length,1);assert.ok(!body.includes('squareup'));assert.match(body,/Reply STOP/);assert.match(body,/Payment due by [A-Z][a-z]{2} \d+, \d{4},/);assert.ok(!body.includes('(UTC)'));
    const url=body.match(/https:\/\/invoices\.example\/i\/[^\s]+/)![0];const token=url.split('/').at(-1)!;assert.equal(token.length,43);assert.ok(url.length<90);
    const {GET}=await import('@/app/i/[token]/route');
    const response=await GET(new Request(url),{params:Promise.resolve({token})});assert.equal(response.status,200);const html=await response.text();
    assert.match(html,/<meta property="og:title" content="Invoice from Embellished Studios">/);
    assert.ok(html.includes(`og:image" content="https://invoices.example/api/public/studio-logo/${logo}"`));
    assert.ok(html.includes(`src="/api/public/studio-logo/${logo}" alt="Embellished Studios logo"`));assert.match(html,/Secure payment through Square/);assert.ok(html.includes(delivery.paymentUrl));
    const foreignUrl=createInvoiceShareUrl({...row,organizationId:foreign});assert.equal(await publicInvoiceShare(foreignUrl.split('/').at(-1)!),null);
    await sendInvoiceSms({...row,smsStatus:'SENT'},sender,delivery);assert.equal(calls,1,'Repeated sends do not duplicate SMS');
   }finally{if(oldSid===undefined)delete process.env.TWILIO_ACCOUNT_SID;else process.env.TWILIO_ACCOUNT_SID=oldSid;if(oldToken===undefined)delete process.env.TWILIO_AUTH_TOKEN;else process.env.TWILIO_AUTH_TOKEN=oldToken;}
  });
  await t.test('old invoices stay on their original account after processor and calendar changes',async()=>{
   await local.query("INSERT INTO studio_payment_accounts(organization_id,stripe_account_id,charges_enabled,payouts_enabled,details_submitted,livemode) VALUES($1,'acct_test',true,true,true,false)",[org]);
   assert.equal((await settingsPOST(req('/api/payments/artists',{artistId:artist,processor:'STRIPE'}),undefined)).status,200);
   const created=await invoicesPOST(req('/api/invoices',{action:'CREATE',requestId:randomUUID(),artistId:artist,clientName:'Stripe client',clientEmail:'synthetic@example.test',dueDays:1,note:'',lines:[{name:'Service',quantity:1,unitCents:100}]}),undefined);assert.equal(created.status,201);assert.equal((await created.json()).invoice.paymentProcessor,'STRIPE');
   assert.equal((await call('SYNC',issued.id)).status,200);
   assert.equal((await local.query('SELECT count(*)::int AS n FROM scheduling_connections WHERE id=$1 AND external_account_id=\'calendar-merchant\'',[legacyCalendar])).rows[0].n,1);
  });
  const deliver=async(merch=merchant)=>{const body=JSON.stringify({type:'invoice.payment_made',merchant_id:merch,data:{object:{invoice:{id:issued.squareInvoiceId}}}});return webhookPOST(new NextRequest('https://sandbox.example/api/payments/square/webhook',{method:'POST',headers:{'x-square-hmacsha256-signature':createHmac('sha256','synthetic').update(values.SQUARE_WEBHOOK_NOTIFICATION_URL+body).digest('base64')},body}));};
  await t.test('authoritative totals and merchant are checked before invoice settlement',async()=>{
   assert.equal((await deliver('foreign-merchant')).status,409);foreignTotal=true;assert.equal((await deliver()).status,503);foreignTotal=false;
   const r=remotes.get(issued.squareInvoiceId);r.status='PAID';r.payment_requests[0].total_completed_amount_money={amount:100,currency:'USD'};orders.get(issued.squareOrderId).tenders=[{id:'payment'}];payment={id:'payment',order_id:issued.squareOrderId,location_id:'loc',status:'COMPLETED',amount_money:{amount:100,currency:'USD'}};
   const verifiedPayment=structuredClone(payment);
   for(const invalid of [{...verifiedPayment,order_id:'foreign-order'},{...verifiedPayment,location_id:'foreign-location'},{...verifiedPayment,amount_money:{amount:101,currency:'USD'}},{...verifiedPayment,amount_money:{amount:100,currency:'CAD'}}]){
    payment=invalid;assert.equal((await deliver()).status,503);assert.equal((await local.query('SELECT status FROM studio_invoices WHERE id=$1',[issued.id])).rows[0].status,'OPEN');
   }payment=verifiedPayment;
   assert.equal((await deliver()).status,200);assert.equal((await deliver()).status,200);
   const row=(await local.query('SELECT status,square_payment_id FROM studio_invoices WHERE id=$1',[issued.id])).rows[0];assert.equal(row.status,'PAID');assert.equal(row.square_payment_id,'payment');assert.equal((await local.query('SELECT count(*)::int AS n FROM invoice_notifications WHERE invoice_id=$1',[issued.id])).rows[0].n,1);
  });
  await t.test('refund timeout is retry-safe and historical seller credentials are retained',async()=>{
   await local.query('UPDATE artists SET user_id=$1 WHERE id=$2',[staff,artist]);
   assert.equal((await call('REFUND',issued.id,'staff')).status,409);await local.query('UPDATE artists SET user_id=$1 WHERE id=$2',[owner,artist]);assert.equal((await call('REFUND',issued.id,'foreign')).status,404);assert.equal(refundCalls,0);
   const first=await call('REFUND',issued.id);assert.equal(first.status,409);assert.equal((await first.json()).invoice.status,'REFUND_PENDING');
   assert.equal((await call('REFUND',issued.id)).status,200);assert.equal(refunds.size,1);
   const synced=await call('SYNC',issued.id);assert.equal((await synced.json()).invoice.status,'REFUNDED');
   assert.equal((await deliver()).status,200);assert.equal((await local.query('SELECT status,refunded_cents FROM studio_invoices WHERE id=$1',[issued.id])).rows[0].status,'REFUNDED');
   const completedRefund=[...refunds.values()][0];completedRefund.status='PENDING';assert.equal((await call('SYNC',issued.id).then(r=>r.json())).invoice.status,'REFUNDED');completedRefund.status='COMPLETED';
  });
  await t.test('cancelled invoices cannot be charged or marked paid locally',async()=>{
   assert.equal((await settingsPOST(req('/api/payments/artists',{artistId:artist,processor:'SQUARE',connectionId:c.id,locationId:'loc'}),undefined)).status,200);
   const created=await invoicesPOST(req('/api/invoices',{action:'CREATE',requestId:randomUUID(),artistId:artist,clientName:'Cancel client',clientEmail:'synthetic@example.test',dueDays:1,note:'',lines:[{name:'Service',quantity:1,unitCents:100}]}),undefined);const row=(await created.json()).invoice;
   assert.equal((await call('ISSUE',row.id)).status,200);assert.equal((await call('MARK_PAID',row.id)).status,409);assert.equal((await call('VOID',row.id)).status,200);assert.equal((await call('SYNC',row.id).then(r=>r.json())).invoice.status,'VOID');
  });
  await t.test('pending refunds reconcile failures without duplicate refund requests',async()=>{
   const created=await invoicesPOST(req('/api/invoices',{action:'CREATE',requestId:randomUUID(),artistId:artist,clientName:'Pending refund client',clientEmail:'synthetic@example.test',dueDays:1,note:'',lines:[{name:'Service',quantity:1,unitCents:100}]}),undefined);
   const row=(await created.json()).invoice;assert.equal((await call('ISSUE',row.id)).status,200);
   const current=(await local.query('SELECT * FROM studio_invoices WHERE id=$1',[row.id])).rows[0];
   const remote=remotes.get(current.square_invoice_id);remote.status='PAID';remote.payment_requests[0].total_completed_amount_money={amount:100,currency:'USD'};
   payment={id:'pending-payment',order_id:current.square_order_id,location_id:'loc',status:'COMPLETED',amount_money:{amount:100,currency:'USD'}};
   orders.get(current.square_order_id).tenders=[{id:payment.id}];
   assert.equal((await call('SYNC',row.id)).status,200);refundPending=true;
   const first=await call('REFUND',row.id);assert.equal(first.status,200);const pending=(await first.json()).invoice;assert.equal(pending.status,'REFUND_PENDING');
   const before=refundCalls;assert.equal((await call('REFUND',row.id)).status,200);assert.equal(refundCalls,before);
   const refund=[...refunds.values()].find(r=>r.id===pending.providerRefundId);assert.ok(refund);refund.status='FAILED';
   assert.equal((await call('SYNC',row.id).then(r=>r.json())).invoice.status,'REFUND_REVIEW');assert.equal((await call('REFUND',row.id)).status,409);assert.equal(refundCalls,before);
   refundPending=false;
   payment={id:'payment',order_id:issued.squareOrderId,location_id:'loc',status:'COMPLETED',amount_money:{amount:100,currency:'USD'},refunded_money:{amount:100,currency:'USD'}};
  });
  await t.test('Square deposits refund through the payment-only connection and enforce owner access',async()=>{
   const clientId=randomUUID(),appointmentId=randomUUID(),ledgerId=randomUUID();
   await local.query("INSERT INTO clients(id,organization_id,first_name,last_name) VALUES($1,$2,'Synthetic','Deposit')",[clientId,org]);
   await local.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,starts_at,ends_at,status,deposit_cents,deposit_status,payment_provider,scheduling_provider) VALUES($1,$2,$3,$4,'2030-02-01','2030-02-02','CONFIRMED',100,'PAID','SQUARE','INTERNAL')",[appointmentId,org,artist,clientId]);
   await local.query("INSERT INTO payments(id,organization_id,appointment_id,provider,purpose,status,amount_cents,currency,provider_checkout_session_id,provider_payment_intent_id,square_merchant_id,square_location_id,square_environment,square_connection_id) VALUES($1,$2,$3,'square','DEPOSIT','PAID',100,'usd','deposit-order','deposit-payment','merchant','loc',$5,$4)",[ledgerId,org,appointmentId,c.id,testEnvironment]);
   payment={id:'deposit-payment',order_id:'deposit-order',location_id:'loc',status:'COMPLETED',amount_money:{amount:100,currency:'USD'}};
   await assert.rejects(refundSquareDeposit(org,appointmentId,ledgerId,staff),/Owner/);
   await assert.rejects(refundSquareDeposit(foreign,appointmentId,ledgerId,otherOwner),/not found/);
   refundPending=true;assert.equal((await refundSquareDeposit(org,appointmentId,ledgerId,owner)).status,'REFUND_PENDING');
   const before=refundCalls;assert.equal((await refundSquareDeposit(org,appointmentId,ledgerId,owner)).status,'REFUND_PENDING');assert.equal(refundCalls,before);
   const remoteRefund=[...refunds.values()].find(r=>r.payment_id==='deposit-payment');remoteRefund.status='COMPLETED';payment.refunded_money={amount:100,currency:'USD'};
   assert.equal((await refundSquareDeposit(org,appointmentId,ledgerId,owner)).status,'REFUNDED');assert.equal(refundCalls,before);
   assert.equal((await local.query('SELECT deposit_status FROM appointments WHERE id=$1',[appointmentId])).rows[0].deposit_status,'REFUNDED');
   refundPending=false;payment={id:'payment',order_id:issued.squareOrderId,location_id:'loc',status:'COMPLETED',amount_money:{amount:100,currency:'USD'},refunded_money:{amount:100,currency:'USD'}};
  });
  await t.test('phone-only invoice updates the Square payer without sending a notification',async()=>{
   const created=await invoicesPOST(req('/api/invoices',{action:'CREATE',requestId:randomUUID(),artistId:artist,clientName:'Phone-only synthetic',clientEmail:'',newClient:{phone:'+12025550123'},dueDays:1,note:'',lines:[{name:'Service',quantity:1,unitCents:100}]}),undefined);
   assert.equal(created.status,201);const row=(await created.json()).invoice;assert.equal((await call('ISSUE',row.id)).status,200);
   const missing=await invoicesPOST(req('/api/invoices',{action:'CREATE',requestId:randomUUID(),artistId:artist,clientName:'No contact',clientEmail:'',dueDays:1,note:'',lines:[{name:'Service',quantity:1,unitCents:100}]}),undefined);
   assert.equal(missing.status,201);const result=await call('ISSUE',(await missing.json()).invoice.id);assert.equal(result.status,409);assert.match((await result.json()).error,/mobile number or email/);
  });
  await t.test('expired or insufficient scopes cannot be used for new financial actions',async()=>{
   missingScope=true;assert.equal((await call('SYNC',issued.id)).status,409);missingScope=false;
   await local.query("UPDATE square_payment_connections SET expires_at=now()-interval '1 minute' WHERE id=$1",[c.id]);
   const before=oauthCalls;assert.equal((await call('SYNC',issued.id)).status,200);assert.equal(oauthCalls,before+1);
   merchant='wrong';assert.equal((await call('SYNC',issued.id)).status,409);merchant='merchant';
  });
 }finally{Object.keys(values).forEach((k,i)=>{if(previous[i]===undefined)delete process.env[k];else process.env[k]=previous[i];});await local.end();await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);await admin.end();}
});
test('Square invoice links and idempotency keys remain restricted',()=>{
 assert.equal(squareKey('refund',randomUUID()).length,45);
 for(const u of ['http://squareupsandbox.com/pay-invoice/test','https://squareupsandbox.com.evil.test/pay-invoice/test','https://user:pass@squareupsandbox.com/pay-invoice/test','https://squareup.com/pay-invoice/live','https://squareupsandbox.com/other'])assert.equal(safeSquareInvoiceUrl(u,'sandbox'),null);
 assert.ok(safeSquareInvoiceUrl('https://squareupsandbox.com/pay-invoice/synthetic','sandbox'));
 assert.ok(safeSquareInvoiceUrl('https://app.squareupsandbox.com/pay-invoice/synthetic','sandbox'));
 assert.equal(safeSquareInvoiceUrl('https://app.squareupsandbox.com.evil.test/pay-invoice/synthetic'),null);
});
