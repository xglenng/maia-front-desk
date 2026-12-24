// Extend accepted request categories without changing existing forms or submissions.
const {readFileSync}=require('node:fs'),{resolve}=require('node:path');
const {root,entries,migrationHash,validateHistory}=require('./migration-history-policy.cjs');
const {verifyTarget}=require('./render-review-followup-migrate.cjs');
const entry=entries[48];
const oldKinds=['PIERCING_REQUEST','TATTOO_REQUEST','HAIR_REQUEST','NAILS_REQUEST','ESTHETICS_REQUEST'];
const newKinds=[...oldKinds,'BARBER_REQUEST','MASSAGE_REQUEST','GENERAL_REQUEST'];
async function check(c){
 const history=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
 const state=validateHistory(history);
 if(![47,48].includes(state.latest.idx)||entry?.tag!=='0048_website_request_types')throw Error('Unexpected website request migration position');
 for(const table of ['request_forms','request_submissions']){
  const rows=(await c.query('SELECT convalidated,pg_get_constraintdef(oid) definition FROM pg_constraint WHERE conrelid=$1::regclass AND conname=$2',[table,table+'_type_check'])).rows;
  const row=rows[0],kinds=row?[...row.definition.matchAll(/'([^']+)'::text/g)].map(m=>m[1]):[];
  const expected=state.latest.idx===47?oldKinds:newKinds;
  if(rows.length!==1||!row.convalidated||JSON.stringify(kinds.sort())!==JSON.stringify([...expected].sort()))throw Error('Request category constraint differs from migration history: '+table);
 }
 return {latest:state.latest.tag,pending:state.latest.idx===47?[entry.tag]:[],readOnly:true};
}
async function apply(c){await c.query('BEGIN');try{
 await c.query("SET LOCAL lock_timeout='5s';SET LOCAL statement_timeout='30s';SELECT pg_advisory_xact_lock(hashtext('maia-website-request-types-0048'));LOCK TABLE drizzle.__drizzle_migrations IN EXCLUSIVE MODE");
 const before=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
 const result=await check(c);
 if(result.pending.length){await c.query(readFileSync(resolve(root,'packages/db/drizzle',entry.tag+'.sql'),'utf8'));await c.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[migrationHash(entry),entry.when]);}
 const after=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
 if(JSON.stringify(after.slice(0,before.length))!==JSON.stringify(before))throw Error('Historical journal changed');
 const verified=await check(c);await c.query('COMMIT');return {...verified,oldJournalPreserved:true,existingFormsUnchanged:true};
 }catch(e){await c.query('ROLLBACK');throw e;}}
module.exports={check,apply};
if(require.main===module){verifyTarget();const mode=process.argv[2];if(!['--check','--apply'].includes(mode))throw Error('Use --check or --apply');if(mode==='--apply'&&process.env.MAIA_APPROVED_WEBSITE_REQUEST_MIGRATION_0048!=='1')throw Error('Explicit production migration approval required');const {Pool}=require('pg');const p=new Pool({connectionString:process.env.DATABASE_URL,max:1});(async()=>{const c=await p.connect();try{console.log(await(mode==='--apply'?apply(c):check(c)));}finally{c.release()}})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>p.end());}
