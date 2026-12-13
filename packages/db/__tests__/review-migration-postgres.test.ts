import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {entries,manifest,migrationHash,validateHistory}=require('../../../scripts/migration-history-policy.cjs');
const {apply,check,verifyTarget}=require('../../../scripts/render-review-followup-migrate.cjs');
const baseline=()=>entries.slice(0,44).map((e:{tag:string;when:number})=>({hash:e.tag==='0028_awesome_frank_castle'?manifest[e.tag].sha256:migrationHash(e),created_at:String(e.when)}));
test('only proven historical migration bytes are accepted; gaps and unknown hashes fail closed',()=>{
 assert.deepEqual(validateHistory(baseline()).legacy,['0028_awesome_frank_castle']);
 const current=baseline();current[28].hash=migrationHash(entries[28]);assert.deepEqual(validateHistory(current).legacy,[]);
 const unknown=baseline();unknown[28].hash='0'.repeat(64);assert.throws(()=>validateHistory(unknown),/Unknown migration hash/);
 const gap=baseline();gap.splice(12,1);assert.throws(()=>validateHistory(gap),/gap/);
 assert.throws(()=>validateHistory([...baseline(),baseline()[43]]),/gap/);
 assert.throws(()=>verifyTarget({DATABASE_URL:'postgresql://localhost/test'}),/Pinned production/);
});
const socket=process.env.MAIA_REVIEW_MIGRATION_TEST_SOCKET;
test('ordered migration rehearsal preserves legacy history, tenant data and draft settings; failures roll back',{skip:!socket},async t=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[A-Za-z0-9]+$/);
 const pool=new Pool({host:socket,port:55449,database:'maia_forms_test',user:process.env.USER,max:2});const c=await pool.connect();
 try{
  assert.equal((await c.query('SHOW data_directory')).rows[0].data_directory,`${socket}/data`);
  await c.query(readFileSync('packages/db/staging/schema.sql','utf8').replace('IN (2, 24, 48, 72, 168)','IN (24, 48, 72, 168)'));
  await c.query('ALTER TABLE appointments DROP CONSTRAINT appointments_location_id_tenant_fk; ALTER TABLE appointments ADD CONSTRAINT appointments_location_id_fk FOREIGN KEY(location_id) REFERENCES studio_locations(id) ON DELETE SET NULL');
  await c.query('CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint)');
  for(const row of baseline())await c.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)',[row.hash,row.created_at]);
  const org=randomUUID(),other=randomUUID(),artist=randomUUID(),client=randomUUID(),location=randomUUID(),foreignLocation=randomUUID(),appointment=randomUUID();
  await c.query("INSERT INTO organizations(id,name,slug) VALUES($1,'Fixture','migration-review'),($2,'Foreign','migration-foreign')",[org,other]);
  await c.query("INSERT INTO artists(id,organization_id,display_name,ai_mode,review_followup_enabled) VALUES($1,$2,'Artist','DRAFT',false)",[artist,org]);
  await c.query("INSERT INTO clients(id,organization_id,first_name) VALUES($1,$2,'Fixture')",[client,org]);
  await c.query("INSERT INTO studio_locations(id,organization_id,name,timezone) VALUES($1,$2,'Location','UTC'),($3,$4,'Foreign','UTC')",[location,org,foreignLocation,other]);
  await c.query("INSERT INTO appointments(id,organization_id,artist_id,client_id,location_id,starts_at,ends_at,status,price_cents,deposit_cents,deposit_status) VALUES($1,$2,$3,$4,$5,'2035-01-01T12:00Z','2035-01-01T13:00Z','CONFIRMED',10000,0,'NOT_REQUIRED')",[appointment,org,artist,client,location]);
  const snapshot=async()=>JSON.stringify({artists:(await c.query('SELECT * FROM artists ORDER BY id')).rows,appointments:(await c.query('SELECT * FROM appointments ORDER BY id')).rows,clients:(await c.query('SELECT * FROM clients ORDER BY id')).rows,history:(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY id')).rows});
  const before=await snapshot();
  const plan=await check(c);assert.equal(plan.readOnly,true);assert.deepEqual(plan.pending,['0044_appointment_location_tenant','0045_review_followup_two_hours']);assert.equal(await snapshot(),before);
  await c.query("UPDATE drizzle.__drizzle_migrations SET hash='unknown' WHERE created_at=$1",[entries[28].when]);
  await assert.rejects(apply(c),/Unknown migration hash/);
  await c.query('UPDATE drizzle.__drizzle_migrations SET hash=$1 WHERE created_at=$2',[manifest['0028_awesome_frank_castle'].sha256,entries[28].when]);assert.equal(await snapshot(),before);
  await c.query('UPDATE appointments SET location_id=$1 WHERE id=$2',[foreignLocation,appointment]);
  await assert.rejects(apply(c),/Cross-tenant/);
  await c.query('UPDATE appointments SET location_id=$1 WHERE id=$2',[location,appointment]);assert.equal(await snapshot(),before);
  // Fail after 0044 was applied and recorded: both its DDL and journal insert must roll back.
  await assert.rejects(apply({query:async(sql:string,args?:unknown[])=>{
   if(typeof sql==='string'&&sql.includes('Extends the allowed timing'))throw Error('Synthetic 0045 failure');
   return c.query(sql,args);
  }}),/Synthetic 0045 failure/);assert.equal(await snapshot(),before);
  await t.test('a conflicting table lock causes a bounded rollback',async()=>{
   const blocker=await pool.connect();try{await blocker.query('BEGIN; LOCK TABLE artists IN ACCESS EXCLUSIVE MODE');await assert.rejects(apply(c),/lock timeout/);}finally{await blocker.query('ROLLBACK');blocker.release();}
   assert.equal(await snapshot(),before);
  });
  const result=await apply(c);assert.equal(result.oldJournalPreserved,true);assert.equal(result.artistSettingsPreserved,true);
  const history=(await c.query('SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY id')).rows;
  assert.deepEqual(history.slice(0,44),baseline());assert.equal(history.length,46);
  assert.equal(history[44].hash,migrationHash(entries[44]));assert.equal(history[45].hash,migrationHash(entries[45]));
  assert.equal((await apply(c)).alreadyApplied,true);assert.equal((await check(c)).pending.length,0);
  assert.equal((await c.query('SELECT ai_mode FROM artists WHERE id=$1',[artist])).rows[0].ai_mode,'DRAFT');
  assert.equal((await c.query('SELECT count(*)::int n FROM messages')).rows[0].n,0);
  await c.query('UPDATE artists SET review_followup_hours=2 WHERE id=$1',[artist]);
  await assert.rejects(c.query('UPDATE artists SET review_followup_hours=3 WHERE id=$1',[artist]),/check constraint/);
  await assert.rejects(c.query('UPDATE appointments SET location_id=$1 WHERE id=$2',[foreignLocation,appointment]),/foreign key/);
  await assert.rejects(c.query("UPDATE drizzle.__drizzle_migrations SET hash='bad' WHERE created_at=$1;",[entries[45].when]).then(()=>apply(c)),/Unknown migration hash/);
 }finally{c.release();await pool.end();}
});
