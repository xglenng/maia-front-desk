/** Opt-in real Square sandbox exercise. Never run against production or customer tenants. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {pool} from '@/packages/db/src';
import {createDepositRequest} from '@/packages/ai/src/tools';
const mode=process.argv[2]||'prepare';
const fixturePath='/private/tmp/maia-square-e2e-fixture.json';
async function main(){
 assert.equal(process.env.MAIA_SQUARE_E2E_LIVE_SANDBOX,'1');
 assert.equal(process.env.MAIA_STAGING_ISOLATED,'1');
 assert.equal(process.env.SQUARE_ENVIRONMENT,'sandbox');
 assert.ok(process.env.SQUARE_APPLICATION_ID?.startsWith('sandbox-'));
 const url=new URL(process.env.DATABASE_URL!);
 assert.equal(url.pathname,'/maia_square_staging');
 assert.ok(url.hostname.startsWith('dpg-dc6aav15efls73b1oglg-a'));
 const session=JSON.parse(readFileSync('/private/tmp/maia-square-sandbox-session.json','utf8'));
 const org=session.organizationId,artist=session.artistId;
 const found=await pool.query("SELECT o.name,a.id FROM organizations o JOIN artists a ON a.organization_id=o.id WHERE o.id=$1 AND a.id=$2 AND o.name='Maia Square Sandbox Test'",[org,artist]);
 assert.equal(found.rowCount,1,'Synthetic tenant required');
 if(mode==='prepare'){
  if(existsSync(fixturePath)){console.log('Existing sandbox fixture retained.');return;}
  const connection=await pool.query("SELECT external_account_id,location_id,square_environment,square_payments_authorized FROM scheduling_connections WHERE organization_id=$1 AND artist_id=$2 AND provider='SQUARE' AND status='CONNECTED'",[org,artist]);
  assert.equal(connection.rowCount,1);assert.equal(connection.rows[0].square_environment,'sandbox');assert.equal(connection.rows[0].square_payments_authorized,true);assert.ok(connection.rows[0].location_id);
  const client=randomUUID(),appointment=randomUUID(),conversation=randomUUID();
  await pool.query("INSERT INTO clients(id,organization_id,first_name,last_name,phone,email,sms_opt_in) VALUES($1,$2,'Synthetic','Sandbox Payment',null,null,false)",[client,org]);
  await pool.query("INSERT INTO conversations(id,organization_id,artist_id,client_id,channel,status) VALUES($1,$2,$3,$4,'WEB_TEST','OPEN')",[conversation,org,artist,client]);
  await pool.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,starts_at,ends_at,status,price_cents,deposit_cents,deposit_status,payment_provider,scheduling_provider,notes) VALUES($1,$2,$3,$4,now()+interval '7 days',now()+interval '7 days 30 minutes','PAYMENT_PENDING',100,100,'PENDING','SQUARE','INTERNAL','SYNTHETIC SQUARE SANDBOX E2E — no real customer or service')",[appointment,org,artist,client]);
  const context={organizationId:org,artistId:artist,clientId:client,conversationId:conversation} as any;
  const result=await createDepositRequest(context,appointment);
  assert.equal(result.provider,'SQUARE');assert.equal(result.amountCents,100);assert.ok('url' in result && typeof result.url==='string');
  const payment=await pool.query('SELECT id,provider_checkout_session_id,square_merchant_id,square_location_id,square_environment,checkout_url FROM payments WHERE organization_id=$1 AND appointment_id=$2',[org,appointment]);
  assert.equal(payment.rowCount,1);assert.equal(payment.rows[0].square_environment,'sandbox');assert.equal(payment.rows[0].square_merchant_id,connection.rows[0].external_account_id);
  const again=await createDepositRequest(context,appointment);assert.ok('url' in again);assert.equal(again.url,result.url);
  writeFileSync(fixturePath,JSON.stringify({organizationId:org,artistId:artist,clientId:client,conversationId:conversation,appointmentId:appointment,paymentId:payment.rows[0].id,orderId:payment.rows[0].provider_checkout_session_id,merchantId:payment.rows[0].square_merchant_id,locationId:payment.rows[0].square_location_id,url:result.url}),{mode:0o600});
  console.log(JSON.stringify({sandboxLinkCreated:true,amountCents:100,ledgerCount:1,retryReusedLink:true,host:new URL(result.url).hostname,appointmentId:appointment}));
 }else if(mode==='verify'){
  const f=JSON.parse(readFileSync(fixturePath,'utf8'));assert.equal(f.organizationId,org);assert.equal(f.artistId,artist);
  const result=await pool.query('SELECT p.status AS payment_status,p.amount_cents,p.currency,p.provider_payment_intent_id,p.confirmation_method,a.status AS appointment_status,a.deposit_status FROM payments p JOIN appointments a ON a.id=p.appointment_id AND a.organization_id=p.organization_id WHERE p.id=$1 AND p.organization_id=$2 AND a.artist_id=$3',[f.paymentId,org,artist]);
  assert.equal(result.rowCount,1);const row=result.rows[0];assert.equal(row.payment_status,'PAID');assert.equal(row.amount_cents,100);assert.equal(row.currency,'usd');assert.equal(row.confirmation_method,'SQUARE_WEBHOOK');assert.equal(row.appointment_status,'CONFIRMED');assert.equal(row.deposit_status,'PAID');assert.ok(row.provider_payment_intent_id);const count=await pool.query('SELECT count(*)::int AS n FROM payments WHERE organization_id=$1 AND appointment_id=$2',[org,f.appointmentId]);assert.equal(count.rows[0].n,1);writeFileSync('/private/tmp/maia-square-e2e-result.json',JSON.stringify({...row,ledgerCount:count.rows[0].n}),{mode:0o600});console.log(JSON.stringify({...row,ledgerCount:count.rows[0].n}));
 }else throw Error('Unsupported sandbox test mode');
}
main().catch(error=>{console.error('Sandbox E2E failed:',error instanceof Error?error.message:'Unknown failure');process.exitCode=1;}).finally(()=>pool.end());
