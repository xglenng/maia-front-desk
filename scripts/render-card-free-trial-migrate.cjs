// Additive 0047 only. Existing studio, subscription, and message rows are unchanged.
const {readFileSync}=require('node:fs'),{resolve}=require('node:path');
const {root,entries,migrationHash,validateHistory}=require('./migration-history-policy.cjs');
const {verifyTarget}=require('./render-review-followup-migrate.cjs');
const entry=entries[47];
async function check(c){
 const history=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
 const state=validateHistory(history);if(![46,47].includes(state.latest.idx)||entry?.tag!=='0047_card_free_trials')throw Error('Unexpected card-free trial migration position');
 const tables=(await c.query("SELECT to_regclass('studio_trials') trials,to_regclass('studio_pilot_passes') passes")).rows[0];
 if(state.latest.idx===46&&(tables.trials||tables.passes))throw Error('Unrecorded trial schema');
 if(state.latest.idx===47){
  if(!tables.trials||!tables.passes)throw Error('Trial schema missing');
  const constraints=(await c.query("SELECT conname,convalidated FROM pg_constraint WHERE conrelid IN ('studio_trials'::regclass,'studio_pilot_passes'::regclass)")).rows;
  for(const name of ['studio_trials_owner_tenant_fk','studio_trials_dates_check','studio_pilot_redeemer_tenant_fk','studio_pilot_dates_check','studio_pilot_redemption_check'])if(!constraints.some(c=>c.conname===name&&c.convalidated))throw Error('Trial constraint missing: '+name);
 }
 return {latest:state.latest.tag,pending:state.latest.idx===46?[entry.tag]:[],readOnly:true};
}
async function apply(c){await c.query('BEGIN');try{
 await c.query("SET LOCAL lock_timeout='5s';SET LOCAL statement_timeout='30s';SELECT pg_advisory_xact_lock(hashtext('maia-card-free-trial-0047'));LOCK TABLE drizzle.__drizzle_migrations IN EXCLUSIVE MODE");
 const before=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
 const result=await check(c);
 if(result.pending.length){await c.query(readFileSync(resolve(root,'packages/db/drizzle',entry.tag+'.sql'),'utf8'));await c.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[migrationHash(entry),entry.when]);}
 const after=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
 if(JSON.stringify(after.slice(0,before.length))!==JSON.stringify(before))throw Error('Historical journal changed');
 const verified=await check(c);await c.query('COMMIT');return {...verified,oldJournalPreserved:true,existingStudiosBackfilled:false};
 }catch(e){await c.query('ROLLBACK');throw e;}}
module.exports={check,apply};
if(require.main===module){verifyTarget();const mode=process.argv[2];if(!['--check','--apply'].includes(mode))throw Error('Use --check or --apply');if(mode==='--apply'&&process.env.MAIA_APPROVED_CARD_FREE_TRIAL_MIGRATION_0047!=='1')throw Error('Explicit production migration approval required');const {Pool}=require('pg');const p=new Pool({connectionString:process.env.DATABASE_URL,max:1});(async()=>{const c=await p.connect();try{console.log(await(mode==='--apply'?apply(c):check(c)));}finally{c.release()}})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.end());}
