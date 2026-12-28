import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NextRequest} from 'next/server';
import type Stripe from 'stripe';
import {pool} from '@/packages/db/src';
import {GET as plans} from '@/app/api/platform/plans/route';
import {GET as access} from '@/app/api/platform/access/route';
import {studioPlan} from '@/packages/billing/plan-summary.server';
const org='11111111-1111-4111-8111-111111111111';
test('platform dashboard denies other owners and artist accounts before querying cross-tenant data',async t=>{
 let user:any=null,reads=0;
 t.mock.method(pool,'query',async(sql:string,args:unknown[])=>{if(sql.includes('FROM auth_sessions'))return {rows:user?[user]:[]};reads++;if(sql.includes('studio_trials')||sql.includes('studio_pilot_passes')){assert.deepEqual(args,[org]);return {rows:[]};}assert.match(sql,/u.organization_id=o.id/);assert.match(sql,/u.role='OWNER'/);assert.match(sql,/w.owner_id=u.id/);assert.match(sql,/id=ANY\(\$1::uuid\[\]\)/);assert.deepEqual(args,[[org]]);return {rows:[{id:org,signup_email:'signup@example.test'}]};});
 const prior=process.env.PLATFORM_ADMIN_USER_IDS,key=process.env.STRIPE_SECRET_KEY;process.env.PLATFORM_ADMIN_USER_IDS='private-operator';delete process.env.STRIPE_SECRET_KEY;
 t.after(()=>{if(prior===undefined)delete process.env.PLATFORM_ADMIN_USER_IDS;else process.env.PLATFORM_ADMIN_USER_IDS=prior;if(key===undefined)delete process.env.STRIPE_SECRET_KEY;else process.env.STRIPE_SECRET_KEY=key;});
 const request=(query='')=>new NextRequest('http://localhost/api/platform/plans'+query,{headers:{cookie:'inkflow_session='+('a'.repeat(64))}});
 assert.equal((await plans(request())).status,401);
 for(const role of ['OWNER','ARTIST']){user={id:'other-owner',role,organization_id:org};assert.equal((await plans(request('?studios='+org))).status,403);assert.equal((await (await access(request())).json()).allowed,false);}
 assert.equal(reads,0);
 user={id:'private-operator',role:'OWNER',organization_id:org};assert.equal((await (await access(request())).json()).allowed,true);
 assert.equal((await plans(request('?studios=invalid'))).status,400);assert.equal(reads,0);
 const response=await plans(request('?studios='+org+','+org));assert.equal(response.status,200);const data=await response.json();assert.deepEqual(data.plans,{[org]:{status:'unavailable'}});assert.deepEqual(data.signupEmails,{[org]:'signup@example.test'});assert.equal(reads,3);
 process.env.PLATFORM_ADMIN_USER_IDS='';assert.equal((await plans(request('?studios='+org))).status,403);
});
test('current plans come from matching Stripe metadata and never turn failures into free or active plans',async()=>{
 let customers:any[]=[{id:'cus_own',metadata:{maiaBillingStudio:org}}],subscriptions:any[]=[],hasMore=false;
 const provider={customers:{search:async(input:any)=>{assert.equal(input.query,`metadata['maiaBillingStudio']:'${org}'`);return {data:customers};}},subscriptions:{list:async(input:any)=>{assert.equal(input.customer,'cus_own');return {data:subscriptions,has_more:hasMore};}}} as unknown as Stripe;
 assert.equal((await studioPlan(provider,org)).status,'not_subscribed');
 const subscription={metadata:{maiaBillingStudio:org},status:'trialing',trial_end:1900000000,cancel_at_period_end:false,livemode:true,items:{has_more:false,data:[{price:{product:{name:'Maia Studio'},unit_amount:6900,currency:'usd',recurring:{interval:'month',interval_count:1}}}]}};
 subscriptions=[{...subscription,metadata:{maiaBillingStudio:'foreign'}}];assert.equal((await studioPlan(provider,org)).status,'not_subscribed');
 subscriptions=[subscription];assert.deepEqual(await studioPlan(provider,org),{status:'trialing',name:'Maia Studio',trialEnd:1900000000,amountCents:6900,currency:'usd',interval:'month',intervalCount:1,cancelAtPeriodEnd:false,testMode:false});
 subscriptions=[subscription,subscription];await assert.rejects(studioPlan(provider,org),/Multiple/);
 subscriptions=[subscription];hasMore=true;await assert.rejects(studioPlan(provider,org),/history/);hasMore=false;
 customers=[{id:'cus_own',metadata:{maiaBillingStudio:'foreign'}}];await assert.rejects(studioPlan(provider,org),/scope/);
 customers=[{},{}];await assert.rejects(studioPlan(provider,org),/Ambiguous/);
});
