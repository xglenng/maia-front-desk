/** Explicitly isolated staging migration/check. Never accepts a production database. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pool} from '@/packages/db/src';
async function main(){
 assert.equal(process.env.MAIA_STAGING_ISOLATED,'1');assert.equal(process.env.SQUARE_ENVIRONMENT,'sandbox');
 const url=new URL(process.env.DATABASE_URL!);assert.equal(url.pathname,'/maia_square_staging');assert.ok(url.hostname.startsWith('dpg-dc6aav15efls73b1oglg-a'));
 const mode=process.argv[2];
 if(mode==='migrate'){
  const c=await pool.connect();try{await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(hashtext('maia-square-choice-0042'))");
   const exists=await c.query("SELECT to_regclass('square_payment_connections') AS t");
   if(!exists.rows[0].t)await c.query(readFileSync('packages/db/drizzle/0042_artist_payment_processors.sql','utf8'));
   await c.query('COMMIT');console.log('Sandbox-only payment processor migration verified.');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }else if(mode==='check'){
  const r=await pool.query("SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'");console.log({sandboxTableCount:r.rows[0].count});
 }else throw Error('Unsupported isolated staging operation');
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Sandbox check failed');process.exitCode=1;}).finally(()=>pool.end());
