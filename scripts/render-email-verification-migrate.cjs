// Additive 0046 only. Existing studio/customer/settings rows are never updated.
const {readFileSync}=require('node:fs'),{resolve}=require('node:path');
const {root,entries,migrationHash,validateHistory}=require('./migration-history-policy.cjs');
const {verifyTarget,preflight}=require('./render-review-followup-migrate.cjs');
const entry=entries[46];
async function check(c){
 const rows=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
 const state=validateHistory(rows);if(![45,46].includes(state.latest.idx)||entry?.tag!=='0046_studio_email_verification')throw Error('Unexpected verification migration position');
 const table=(await c.query("SELECT to_regclass('studio_email_verifications') AS name")).rows[0].name;
 if(state.latest.idx===45){if(table)throw Error('Unrecorded verification schema');await preflight(c);}
 else{
  if(!table)throw Error('Verification schema missing');
  const constraints=(await c.query("SELECT conname,convalidated FROM pg_constraint WHERE conrelid='studio_email_verifications'::regclass")).rows;
  if(!constraints.some(v=>v.conname==='studio_email_verifications_owner_tenant_fk')||!constraints.some(v=>v.conname==='studio_email_verifications_token_check')||constraints.some(v=>!v.convalidated))throw Error('Verification constraints missing');
 }
 return {latest:state.latest.tag,pending:state.latest.idx===45?[entry.tag]:[],readOnly:true};
}
async function apply(c){
 await c.query('BEGIN');try{
  await c.query("SET LOCAL lock_timeout='5s';SET LOCAL statement_timeout='30s';SELECT pg_advisory_xact_lock(hashtext('maia-email-verification-0046'));LOCK TABLE drizzle.__drizzle_migrations IN EXCLUSIVE MODE");
  const before=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
  const result=await check(c);
  if(result.pending.length){await c.query(readFileSync(resolve(root,'packages/db/drizzle',entry.tag+'.sql'),'utf8'));await c.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[migrationHash(entry),entry.when]);}
  const after=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
  if(JSON.stringify(after.slice(0,before.length))!==JSON.stringify(before))throw Error('Historical journal changed');
  const verified=await check(c);await c.query('COMMIT');return {...verified,oldJournalPreserved:true,existingStudiosBackfilled:false};
 }catch(e){await c.query('ROLLBACK');throw e;}
}
module.exports={check,apply};
if(require.main===module){
 verifyTarget();const mode=process.argv[2];if(!['--check','--apply'].includes(mode))throw Error('Use --check or --apply');
 if(mode==='--apply'&&process.env.MAIA_APPROVED_EMAIL_VERIFICATION_MIGRATION_0046!=='1')throw Error('Explicit production migration approval required');
 const {Pool}=require('pg');const p=new Pool({connectionString:process.env.DATABASE_URL,max:1});
 (async()=>{const c=await p.connect();try{console.log(await(mode==='--apply'?apply(c):check(c)));}finally{c.release()}})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.end());
}
