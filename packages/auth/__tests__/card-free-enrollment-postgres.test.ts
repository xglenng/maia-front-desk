import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {grantFeatures} from '@/packages/billing/trial-policy';
const socket=process.env.MAIA_CARD_FREE_ENROLLMENT_TEST_SOCKET;
test('scoped enrollment requires verified owner/no subscription, preserves plan and other studios, never resets a trial',{skip:!socket},async()=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[A-Za-z0-9]+$/);
 const p=new Pool({host:socket,port:55449,user:process.env.USER,database:'maia_forms_test'});
 const {enroll}=createRequire(import.meta.url)(process.cwd()+'/scripts/render-enroll-card-free-account.cjs');
 try{
  assert.equal((await p.query('SHOW data_directory')).rows[0].data_directory,socket+'/data');
  await p.query(readFileSync('packages/db/staging/schema.sql','utf8'));
  const org=randomUUID(),owner=randomUUID(),other=randomUUID(),artist=randomUUID();
  const account={ownerId:owner,organizationId:org,email:'repair@example.test'};
  await p.query("INSERT INTO organizations(id,name,slug) VALUES($1::uuid,'Repair fixture',$1::text),($2::uuid,'Untouched',$2::text)",[org,other]);
  await p.query("INSERT INTO users(id,organization_id,name,email,role) VALUES($1,$2,'Owner',$3,'OWNER')",[owner,org,account.email]);
  await p.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[owner]);
  await p.query("INSERT INTO studio_email_verifications(organization_id,owner_id,email) VALUES($1,$2,$3)",[org,owner,account.email]);
  await p.query("INSERT INTO artists(id,organization_id,user_id,display_name,ai_mode) VALUES($1,$2,$3,'Owner','ASSISTED')",[artist,org,owner]);
  await p.query("INSERT INTO artists(organization_id,display_name,ai_mode) VALUES($1,'Other','ASSISTED')",[other]);
  let paid=false,wrongPlan=false;const expired:string[]=[];
  const stripe={customers:{search:async()=>({data:[{id:'cus_fixture',metadata:{maiaBillingStudio:org}}],has_more:false})},subscriptions:{list:async()=>({data:paid?[{status:'active'}]:[],has_more:false})},checkout:{sessions:{list:async()=>({data:[{id:'cs_fixture',status:'open',mode:'subscription',customer:'cus_fixture',metadata:{maiaBillingStudio:org,maiaPlan:wrongPlan?'premium':'starter',maiaAiAddon:'false'}}],has_more:false}),expire:async(id:string)=>{expired.push(id);return {status:'expired'};}}}};
  const c=await p.connect();try{
   await assert.rejects(enroll(c,stripe,account),/verified owner/);
   await p.query('UPDATE studio_email_verifications SET verified_at=now() WHERE organization_id=$1',[org]);
   paid=true;await assert.rejects(enroll(c,stripe,account),/Subscription history/);paid=false;
   wrongPlan=true;await assert.rejects(enroll(c,stripe,account),/selected plan/);wrongPlan=false;
   assert.equal(expired.length,0);assert.equal((await p.query('SELECT count(*)::int n FROM studio_trials')).rows[0].n,0);
   const result=await enroll(c,stripe,account);assert.equal(result.trial.plan_id,'starter');assert.equal(result.trial.ai_addon,true);
   assert.deepEqual(grantFeatures({source:'trial',planId:result.trial.plan_id,aiAddon:result.trial.ai_addon,endsAt:result.trial.expires_at.toISOString()}),{consentForms:false,aiReplies:true,planId:'starter',legacy:false});
   assert.equal(+result.trial.expires_at-+result.trial.started_at,30*86400000);assert.deepEqual(expired,['cs_fixture']);
   await assert.rejects(enroll(c,stripe,account),/already enrolled/);assert.deepEqual(expired,['cs_fixture']);
   assert.equal((await p.query('SELECT ai_mode FROM artists WHERE id=$1',[artist])).rows[0].ai_mode,'DRAFT');
   assert.equal((await p.query('SELECT ai_mode FROM artists WHERE organization_id=$1',[other])).rows[0].ai_mode,'ASSISTED');
   assert.equal((await p.query('SELECT count(*)::int n FROM studio_trials WHERE organization_id=$1',[other])).rows[0].n,0);
   assert.equal((await p.query('SELECT count(*)::int n FROM messages')).rows[0].n,0);
  }finally{c.release();}
 }finally{await p.end();}
});
