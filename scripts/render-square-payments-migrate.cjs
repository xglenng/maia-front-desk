// Authorized payment release only. Existing customer and payment records are preserved.
const {readFileSync}=require('node:fs');const {createHash}=require('node:crypto');
const entries=JSON.parse(readFileSync('packages/db/drizzle/meta/_journal.json','utf8')).entries.slice(0,43);
const hash=e=>createHash('sha256').update(readFileSync('packages/db/drizzle/'+e.tag+'.sql')).digest('hex');
function verifyTarget(env=process.env){const u=new URL(env.DATABASE_URL||'');if(env.MAIA_APPROVED_SQUARE_PRODUCTION_RELEASE!=='1'||env.RENDER_SERVICE_ID!=='srv-dbd4k6qvcj2c73es2n30'||u.pathname!=='/maia_render_production'||!u.hostname.startsWith('dpg-dbd69j7b9u1s73dgmev0-a'))throw Error('Approved production payment target required.');}
async function apply(client){
 if(entries.length!==43||entries[41].tag!=='0041_square_payment_binding'||entries[42].tag!=='0042_artist_payment_processors')throw Error('Unexpected release journal.');
 await client.query('BEGIN');try{
  await client.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'; SELECT pg_advisory_xact_lock(hashtext('maia-square-production-release'))");
  const history=(await client.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at')).rows;
  if(!history.length)throw Error('Missing production migration history.');
  for(const row of history){const e=entries.find(e=>Number(row.created_at)===e.when);if(!e||row.hash!==hash(e))throw Error('Unrecognized migration history.');}
  const latest=Number(history.at(-1).created_at);if(latest!==entries[38].when&&latest!==entries[42].when)throw Error('Unexpected production migration position.');
  const counts=await client.query('SELECT (SELECT count(*)::int FROM payments) AS payments,(SELECT count(*)::int FROM studio_invoices) AS invoices');
  // These two changes were previously applied by operator tooling, without journal rows.
  // Verify their actual definitions before recording them; never run their DDL twice.
  const columns=(await client.query("SELECT column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='artist_clients' ORDER BY column_name")).rows;
  if(JSON.stringify(columns)!==JSON.stringify([{column_name:'artist_id',data_type:'uuid',is_nullable:'NO'},{column_name:'client_id',data_type:'uuid',is_nullable:'NO'},{column_name:'created_at',data_type:'timestamp with time zone',is_nullable:'NO'},{column_name:'organization_id',data_type:'uuid',is_nullable:'NO'}]))throw Error('Artist client schema differs from migration 0039.');
  const definitions=(await client.query("SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='artist_clients'::regclass")).rows.map(r=>r.definition.replaceAll('public.',''));
  for(const expected of ['FOREIGN KEY (artist_id, organization_id) REFERENCES artists(id, organization_id)','FOREIGN KEY (client_id, organization_id) REFERENCES clients(id, organization_id)','FOREIGN KEY (organization_id) REFERENCES organizations(id)'])if(!definitions.includes(expected))throw Error('Artist client tenant constraint differs.');
  const unique=await client.query("SELECT 1 FROM pg_index WHERE indrelid='artist_clients'::regclass AND indisunique AND indkey::text=(SELECT string_agg(attnum::text,' ' ORDER BY array_position(ARRAY['artist_id','client_id'],attname::text)) FROM pg_attribute WHERE attrelid='artist_clients'::regclass AND attname IN ('artist_id','client_id'))");if(unique.rowCount!==1)throw Error('Artist client unique binding differs.');
  const nullable=(await client.query("SELECT is_nullable FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='users' AND column_name='organization_id'")).rows[0]?.is_nullable;
  const scope=(await client.query("SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='users'::regclass AND conname='users_platform_account_scope'")).rows[0]?.definition||'';
  if(nullable!=='YES'||!scope.includes("role = 'PLATFORM_ADMIN'::text")||!scope.includes("role <> 'PLATFORM_ADMIN'::text")||!scope.includes('organization_id IS NULL')||!scope.includes('organization_id IS NOT NULL'))throw Error('Platform admin schema differs from migration 0040.');
  for(const e of entries.slice(39)){
   if(history.some(r=>Number(r.created_at)===e.when))continue;
   if(e.idx>=41)await client.query(readFileSync('packages/db/drizzle/'+e.tag+'.sql','utf8'));
   await client.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[hash(e),e.when]);
  }
  const after=await client.query('SELECT (SELECT count(*)::int FROM payments) AS payments,(SELECT count(*)::int FROM studio_invoices) AS invoices');if(JSON.stringify(after.rows)!==JSON.stringify(counts.rows))throw Error('Financial record counts changed.');
  await client.query('COMMIT');return {migrationsVerifiedThrough:42,financialRecordCountsPreserved:true};
 }catch(e){await client.query('ROLLBACK');throw e;}
}
module.exports={verifyTarget,apply};
if(require.main===module){verifyTarget();const {Pool}=require('pg');const pool=new Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:10000});(async()=>{const c=await pool.connect();try{console.log(await apply(c));}finally{c.release();}})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());}
