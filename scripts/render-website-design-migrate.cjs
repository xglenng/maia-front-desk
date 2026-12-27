// Approved release-specific migration. No existing studio rows are changed.
const {readFileSync}=require('node:fs'),{resolve}=require('node:path');
const {root,entries,migrationHash,validateHistory}=require('./migration-history-policy.cjs');
const {verifyTarget}=require('./render-review-followup-migrate.cjs');
const entry=entries[49];
async function check(c){
 const history=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
 const state=validateHistory(history);if(![48,49].includes(state.latest.idx)||entry?.tag!=='0049_studio_website_designs')throw Error('Unexpected website design migration position');
 const table=(await c.query("SELECT to_regclass('studio_website_designs') present")).rows[0].present;
 if(state.latest.idx===48&&table)throw Error('Unjournaled website design table requires review');
 if(state.latest.idx===49){
  const columns=(await c.query("SELECT column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='studio_website_designs' ORDER BY ordinal_position")).rows;
  if(JSON.stringify(columns)!==JSON.stringify([
   {column_name:'organization_id',data_type:'uuid',is_nullable:'NO'},{column_name:'draft',data_type:'jsonb',is_nullable:'YES'},
   {column_name:'published',data_type:'jsonb',is_nullable:'YES'},{column_name:'version',data_type:'integer',is_nullable:'NO'},
   {column_name:'published_at',data_type:'timestamp with time zone',is_nullable:'YES'},{column_name:'updated_at',data_type:'timestamp with time zone',is_nullable:'NO'}
  ]))throw Error('Website design columns differ from expected schema');
  const constraints=(await c.query("SELECT conname,convalidated FROM pg_constraint WHERE conrelid='studio_website_designs'::regclass ORDER BY conname")).rows;
  if(constraints.length!==3||constraints.some(row=>!row.convalidated))throw Error('Website design constraints require review');
 }
 return {latest:state.latest.tag,pending:state.latest.idx===48?[entry.tag]:[],readOnly:true};
}
async function apply(c){await c.query('BEGIN');try{
 await c.query("SET LOCAL lock_timeout='5s';SET LOCAL statement_timeout='30s';SELECT pg_advisory_xact_lock(hashtext('maia-website-designs-0049'));LOCK TABLE drizzle.__drizzle_migrations IN EXCLUSIVE MODE");
 const before=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;
 const plan=await check(c);if(plan.pending.length){await c.query(readFileSync(resolve(root,'packages/db/drizzle',entry.tag+'.sql'),'utf8'));await c.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[migrationHash(entry),entry.when]);}
 const after=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at,id')).rows;if(JSON.stringify(after.slice(0,before.length))!==JSON.stringify(before))throw Error('Historical migration journal changed');
 const verified=await check(c);await c.query('COMMIT');return {...verified,readOnly:false,oldJournalPreserved:true,alreadyApplied:!plan.pending.length};
 }catch(error){await c.query('ROLLBACK');throw error;}}
module.exports={check,apply};
if(require.main===module){verifyTarget();const mode=process.argv[2];if(!['--check','--apply'].includes(mode))throw Error('Use --check or --apply');if(mode==='--apply'&&process.env.MAIA_APPROVED_WEBSITE_DESIGN_MIGRATION_0049!=='1')throw Error('Explicit production migration approval required');const {Pool}=require('pg'),p=new Pool({connectionString:process.env.DATABASE_URL,max:1});(async()=>{const c=await p.connect();try{console.log(await(mode==='--apply'?apply(c):check(c)));}finally{c.release();}})().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>p.end());}
