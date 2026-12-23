// Scoped repair. Never automatically backfill accounts or restart existing trials.
const {verifyTarget}=require('./render-review-followup-migrate.cjs');
const expected={email:'garrettglenn86@gmail.com',ownerId:'8e4c706c-e1b1-47b6-97c8-fd73a890838b',organizationId:'ed8fc0dc-aff7-483c-9d1a-4072d4877d38'};
async function enroll(c,stripe,account=expected){
 await c.query('BEGIN');try{
  await c.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'");
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['maia-trial:'+account.organizationId]);
  const {rows}=await c.query("SELECT u.id FROM users u JOIN auth_credentials a ON a.user_id=u.id JOIN studio_email_verifications v ON v.organization_id=u.organization_id AND v.owner_id=u.id WHERE u.id=$1 AND u.organization_id=$2 AND lower(btrim(u.email))=$3 AND u.role='OWNER' AND a.active AND v.verified_at IS NOT NULL AND v.email=lower(btrim(u.email)) FOR UPDATE OF u",[account.ownerId,account.organizationId,account.email]);
  if(rows.length!==1)throw Error('Expected active, verified owner required');
  if((await c.query('SELECT 1 FROM studio_trials WHERE organization_id=$1',[account.organizationId])).rowCount)throw Error('Trial already enrolled; do not reset it');
  const artists=(await c.query('SELECT id FROM artists WHERE organization_id=$1 AND user_id=$2 FOR UPDATE',[account.organizationId,account.ownerId])).rows;
  if(artists.length!==1)throw Error('Expected exactly one owner artist profile');
  const customers=await stripe.customers.search({query:"metadata['maiaBillingStudio']:'"+account.organizationId+"'",limit:2});
  if(customers.has_more||customers.data.length>1)throw Error('Ambiguous billing customer');
  let expired=0;const customer=customers.data[0];
  if(customer){
   if(customer.metadata.maiaBillingStudio!==account.organizationId)throw Error('Wrong billing customer');
   const subscriptions=await stripe.subscriptions.list({customer:customer.id,status:'all',limit:100});
   if(subscriptions.has_more||subscriptions.data.length)throw Error('Subscription history requires separate review');
   const checkouts=await stripe.checkout.sessions.list({customer:customer.id,limit:100});
   if(checkouts.has_more)throw Error('Checkout history requires separate review');
   const open=checkouts.data.filter(s=>s.status==='open');
   for(const s of open)if(s.mode!=='subscription'||s.customer!==customer.id||s.metadata?.maiaBillingStudio!==account.organizationId||s.metadata.maiaPlan!=='starter'||s.metadata.maiaAiAddon!=='false')throw Error('Unexpected open checkout; review selected plan');
   for(const s of open){if((await stripe.checkout.sessions.expire(s.id)).status!=='expired')throw Error('Unable to close stale checkout');expired++;}
  }
  const trial=(await c.query("INSERT INTO studio_trials(organization_id,owner_id,plan_id,ai_addon,started_at,expires_at) VALUES($1,$2,'starter',false,now(),now()+interval '30 days') RETURNING plan_id,ai_addon,started_at,expires_at",[account.organizationId,account.ownerId])).rows[0];
  await c.query("UPDATE artists SET ai_mode='DRAFT' WHERE id=$1 AND organization_id=$2 AND user_id=$3",[artists[0].id,account.organizationId,account.ownerId]);
  await c.query('COMMIT');return {trial,expiredUnpaidCheckouts:expired,ownerArtistDraft:true};
 }catch(e){await c.query('ROLLBACK');throw e;}
}
module.exports={enroll,expected};
if(require.main===module){
 verifyTarget();
 if(process.env.MAIA_APPROVED_CARD_FREE_ACCOUNT_ENROLLMENT!==expected.email)throw Error('Explicit approval for the named account repair required');
 const {Pool}=require('pg'),Stripe=require('stripe');const p=new Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:15000});
 (async()=>{const c=await p.connect();try{console.log(await enroll(c,new Stripe(process.env.STRIPE_SECRET_KEY,{timeout:10000,maxNetworkRetries:0})));}finally{c.release();await p.end()}})().catch(e=>{console.error(e.message);process.exitCode=1});
}
