import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import Stripe from 'stripe';
import {NextRequest,NextResponse} from 'next/server';
import {pool} from '@/packages/db/src';
const socket=process.env.MAIA_BILLING_FEATURE_TEST_SOCKET;
test('authenticated feature enforcement is tenant-scoped, fail-closed and preserves SMS consent/history',{skip:!socket},async t=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[A-Za-z0-9]+$/);
 const local=new Pool({host:socket,port:55449,database:'maia_forms_test',user:process.env.USER});
 const env={...process.env};const keys=['STRIPE_SECRET_KEY','NEXT_PUBLIC_APP_URL','MAIA_TIERED_BILLING_STARTS_AT','MAIA_STRIPE_STARTER_PRICE_ID','MAIA_STRIPE_PROFESSIONAL_PRICE_ID','MAIA_STRIPE_PREMIUM_PRICE_ID','MAIA_STRIPE_AI_ADDON_PRICE_ID'];
 t.after(()=>{for(const key of keys){if(env[key]===undefined)delete process.env[key];else process.env[key]=env[key];}});
 try{
  assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,`${socket}/data`);
  await local.query(readFileSync('packages/db/staging/schema.sql','utf8'));
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  t.mock.method(globalThis,'fetch',async()=>{throw Error('No live provider requests allowed');});
  Object.assign(process.env,{STRIPE_SECRET_KEY:'sk_test_synthetic',NEXT_PUBLIC_APP_URL:'http://localhost',MAIA_TIERED_BILLING_STARTS_AT:'2000-01-01T00:00:00Z',MAIA_STRIPE_STARTER_PRICE_ID:'price_starter',MAIA_STRIPE_PROFESSIONAL_PRICE_ID:'price_professional',MAIA_STRIPE_PREMIUM_PRICE_ID:'price_premium',MAIA_STRIPE_AI_ADDON_PRICE_ID:'price_ai'});
  const tiers=new Map<string,{plan:string;addon:boolean;legacy?:boolean;failure?:boolean}>();let reads=0;
  t.mock.method((Stripe as any).resources.Customers.prototype,'search',async({query}:{query:string})=>{
   reads++;const org=query.match(/:'([^']+)'/)![1];if(tiers.get(org)?.failure)throw Error('Synthetic provider outage');
   return {data:tiers.get(org)?.legacy?[]:[{id:'cus_'+org,metadata:{maiaBillingStudio:org}}],has_more:false};
  });
  t.mock.method((Stripe as any).resources.Subscriptions.prototype,'list',async({customer}:{customer:string})=>{
   const org=customer.slice(4),tier=tiers.get(org)!;
   const item=(id:string,amount:number)=>({quantity:1,price:{id,currency:'usd',unit_amount:amount,livemode:false,active:true,recurring:{interval:'month',interval_count:1,usage_type:'licensed'}}});
   return {data:[{status:'active',created:1,metadata:{maiaBillingStudio:org,maiaPlanCatalog:'tiered-2026-12',maiaPlan:tier.plan,maiaAiAddon:String(tier.addon)},items:{data:[item('price_'+tier.plan,({starter:3000,professional:6900,premium:12900} as Record<string,number>)[tier.plan]),...(tier.addon?[item('price_ai',5000)]:[])]}}],has_more:false};
  });
  const {protectedRoute}=await import('@/packages/auth/server');
  let calls=0;const handler=protectedRoute(async()=>{calls++;return NextResponse.json({ok:true});});
  for(const [plan,addon,consent,ai,legacy,failure] of [['starter',false,false,false,false,false],['starter',true,false,true,false,false],['professional',false,true,false,false,false],['professional',true,true,true,false,false],['premium',false,true,true,false,false],['starter',false,true,true,true,false],['premium',false,false,false,false,true]] as const){
   const org=randomUUID(),owner=randomUUID(),token=randomUUID().replaceAll('-','').repeat(2);tiers.set(org,{plan,addon,legacy,failure});
   await local.query("INSERT INTO organizations(id,name,slug,created_at) VALUES($1,'Fixture',$2,$3)",[org,org,legacy?'1990-01-01T00:00Z':'2035-01-01T00:00Z']);
   await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,$3,'Owner','OWNER')",[owner,org,owner+'@example.invalid']);
   await local.query("INSERT INTO auth_credentials(user_id,password_hash,active) VALUES($1,'unusable',true)",[owner]);
   await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),owner]);
   const request=(path:string,method='POST',body:unknown={})=>new NextRequest('http://localhost'+path,{method,headers:{origin:'http://localhost',cookie:'inkflow_session='+token,'content-type':'application/json'},...(!['GET','DELETE'].includes(method)?{body:JSON.stringify(body)}:{})});
   assert.equal((await handler(request('/api/waiver-integrations'),{})).status,consent?200:403);
   assert.equal((await handler(request('/api/ai/settings','PUT'),{})).status,ai?200:403);
   assert.equal((await handler(request('/api/consent-forms'),{})).status,200,'SMS opt-in is not a paid service consent form');
   assert.equal((await handler(request('/api/waiver-integrations','GET'),{})).status,200,'Existing form history remains accessible');
   const count=calls,readCount=reads;
   assert.equal((await handler(request('/api/waiver-integrations','POST',{organizationId:randomUUID()}),{})).status,403);
   assert.equal(calls,count);assert.equal(reads,readCount,'Authorization precedes billing reads');
  }
 }finally{await local.end();}
});
