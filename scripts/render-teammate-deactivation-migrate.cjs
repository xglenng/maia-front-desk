// Additive release migration: never deactivates production teammates.
const {readFileSync}=require('node:fs');const {createHash}=require('node:crypto');
const entries=JSON.parse(readFileSync('packages/db/drizzle/meta/_journal.json','utf8')).entries.slice(0,44);
const hash=e=>createHash('sha256').update(readFileSync('packages/db/drizzle/'+e.tag+'.sql')).digest('hex');
function verifyTarget(){const u=new URL(process.env.DATABASE_URL||'');if(process.env.MAIA_APPROVED_TEAM_DEACTIVATION_RELEASE!=='1'||process.env.RENDER_SERVICE_ID!=='srv-dbd4k6qvcj2c73es2n30'||u.pathname!=='/maia_render_production'||!u.hostname.startsWith('dpg-dbd69j7b9u1s73dgmev0-a'))throw Error('Approved teammate-deactivation production target required.');}
async function apply(client){
 if(entries.length!==44||entries[43].tag!=='0043_teammate_deactivation')throw Error('Unexpected release journal.');
 await client.query('BEGIN');try{
  await client.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'; SELECT pg_advisory_xact_lock(hashtext('maia-teammate-deactivation-release'))");
  const history=(await client.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at')).rows;
  for(const row of history){const e=entries.find(e=>Number(row.created_at)===e.when);if(!e||hash(e)!==row.hash)throw Error('Migration history mismatch.');}
  const latest=Number(history.at(-1)?.created_at);if(latest===entries[43].when){await client.query('COMMIT');return {alreadyApplied:true};}
  if(latest!==entries[42].when)throw Error('Expected production migration 0042.');
  const countSQL='SELECT (SELECT count(*) FROM artists) AS artists,(SELECT count(*) FROM users) AS users,(SELECT count(*) FROM appointments) AS appointments,(SELECT count(*) FROM payments) AS payments,(SELECT count(*) FROM studio_invoices) AS invoices,(SELECT count(*) FROM clients) AS clients,(SELECT count(*) FROM messages) AS messages';
  const before=(await client.query(countSQL)).rows;
  await client.query(readFileSync('packages/db/drizzle/0043_teammate_deactivation.sql','utf8'));
  if((await client.query('SELECT id FROM artists WHERE deactivated_at IS NOT NULL')).rowCount)throw Error('Migration unexpectedly deactivated a teammate.');
  if(JSON.stringify((await client.query(countSQL)).rows)!==JSON.stringify(before))throw Error('History counts changed.');
  await client.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[hash(entries[43]),entries[43].when]);
  await client.query('COMMIT');return {migration:43,historyPreserved:true,noTeammatesDeactivated:true};
 }catch(error){await client.query('ROLLBACK');throw error;}
}
module.exports={apply,verifyTarget};
if(require.main===module){verifyTarget();const {Pool}=require('pg');const p=new Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:10000});(async()=>{const c=await p.connect();try{console.log(await apply(c));}finally{c.release();}})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.end());}
