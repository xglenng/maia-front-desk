// Release-specific, ordered 0044 -> 0045 rollout. No journal row is rewritten.
const {readFileSync}=require('node:fs');const {resolve}=require('node:path');
const {root,entries,manifest,migrationHash,validateHistory}=require('./migration-history-policy.cjs');
function verifyTarget(env=process.env){
 const u=new URL(env.DATABASE_URL||'');
 if(env.RENDER_SERVICE_ID!=='srv-dbd4k6qvcj2c73es2n30'||u.pathname!=='/maia_render_production'||!u.hostname.startsWith('dpg-dbd69j7b9u1s73dgmev0-a'))throw Error('Pinned production review target required');
}
async function constraints(client,table){return(await client.query('SELECT conname,convalidated,pg_get_constraintdef(oid) definition FROM pg_constraint WHERE conrelid=$1::regclass',[table])).rows;}
const normalized=definition=>definition.replaceAll('public.','');
async function preflight(client){
 const history=(await client.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
 const state=validateHistory(history);
 if(![43,44,45].includes(state.latest.idx)||entries[44]?.tag!=='0044_appointment_location_tenant'||entries[45]?.tag!=='0045_review_followup_two_hours')throw Error('Unexpected release migration position');
 const columns=(await client.query("SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='owner_welcome_emails' ORDER BY ordinal_position")).rows;
 if(JSON.stringify(columns)!==JSON.stringify(manifest.welcomeColumns))throw Error('Historical 0028 schema columns differ');
 const welcome=await constraints(client,'owner_welcome_emails');
 const definitions=welcome.map(r=>normalized(r.definition)).sort();
 if(welcome.some(r=>!r.convalidated)||JSON.stringify(definitions)!==JSON.stringify([...manifest.welcomeConstraints].sort()))throw Error('Historical 0028 constraints differ');
 const index=(await client.query("SELECT indisvalid,indisunique,pg_get_indexdef(indexrelid,1,true) first_column,pg_get_indexdef(indexrelid,2,true) second_column FROM pg_index WHERE indexrelid=to_regclass('owner_welcome_emails_due_idx')")).rows[0];
 if(!index?.indisvalid||index.indisunique||index.first_column!=='status'||index.second_column!=='run_at')throw Error('Historical 0028 due index differs');
 const location=(await constraints(client,'appointments')).filter(r=>['appointments_location_id_fk','appointments_location_id_tenant_fk'].includes(r.conname));
 const expected=state.latest.idx>=44?'FOREIGN KEY (location_id, organization_id) REFERENCES studio_locations(id, organization_id) ON DELETE SET NULL':'FOREIGN KEY (location_id) REFERENCES studio_locations(id) ON DELETE SET NULL';
 if(location.length!==1||!location[0].convalidated||normalized(location[0].definition)!==expected)throw Error('Appointment location constraint differs from recorded history');
 const violations=await client.query('SELECT 1 FROM appointments a LEFT JOIN studio_locations l ON l.id=a.location_id AND l.organization_id=a.organization_id WHERE a.location_id IS NOT NULL AND l.id IS NULL LIMIT 1');
 if(violations.rowCount)throw Error('Cross-tenant or missing appointment location; manual review required');
 const review=(await constraints(client,'artists')).find(r=>r.conname==='artists_review_followup_hours_check');
 const values=state.latest.idx>=45?'2, 24, 48, 72, 168':'24, 48, 72, 168';
 if(!review?.convalidated||review.definition!==`CHECK ((review_followup_hours = ANY (ARRAY[${values}])))`)throw Error('Review timing constraint differs from recorded history');
 return {history,state};
}
async function check(client){await client.query('BEGIN READ ONLY');try{await client.query("SET LOCAL statement_timeout='30s'");const {state}=await preflight(client);await client.query('ROLLBACK');return {latest:state.latest.tag,recognizedHistoricalVersions:state.legacy,pending:entries.slice(state.latest.idx+1,46).map(e=>e.tag),readOnly:true};}catch(e){await client.query('ROLLBACK');throw e;}}
async function apply(client){
 await client.query('BEGIN');try{
  await client.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'; SELECT pg_advisory_xact_lock(hashtext('maia-review-followup-0044-0045'))");
  // Lock affected tables before auditing and changing constraints. No customer rows are modified.
  await client.query('LOCK TABLE drizzle.__drizzle_migrations IN EXCLUSIVE MODE; LOCK TABLE artists, appointments IN ACCESS EXCLUSIVE MODE');
  const {history,state}=await preflight(client);
  const snapshot=async()=>JSON.stringify((await client.query('SELECT id,review_followup_enabled,review_followup_hours,google_review_url,review_followup_message,ai_mode FROM artists ORDER BY id')).rows);
  const settings=await snapshot();
  for(const entry of entries.slice(state.latest.idx+1,46)){
   await client.query(readFileSync(resolve(root,'packages/db/drizzle',entry.tag+'.sql'),'utf8'));
   await client.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[migrationHash(entry),entry.when]);
  }
  const original=(await client.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows.slice(0,history.length);
  if(JSON.stringify(original)!==JSON.stringify(history)||await snapshot()!==settings)throw Error('Existing journal or artist settings changed');
  await preflight(client);await client.query('COMMIT');
  return {migrationsVerifiedThrough:45,oldJournalPreserved:true,artistSettingsPreserved:true,alreadyApplied:state.latest.idx===45};
 }catch(e){await client.query('ROLLBACK');throw e;}
}
module.exports={verifyTarget,preflight,check,apply};
if(require.main===module){
 verifyTarget();const mode=process.argv[2]||'--check';
 if(!['--check','--apply'].includes(mode))throw Error('Use --check or --apply');
 if(mode==='--apply'&&process.env.MAIA_APPROVED_REVIEW_MIGRATION_0044_0045!=='1')throw Error('Explicit approval for the ordered 0044/0045 production rollout required');
 const {Pool}=require('pg');const p=new Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:15000});
 (async()=>{const c=await p.connect();try{console.log(await(mode==='--apply'?apply(c):check(c)));}finally{c.release();}})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.end());
}
