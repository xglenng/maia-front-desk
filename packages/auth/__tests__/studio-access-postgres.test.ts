import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import Stripe from 'stripe';
import {NextRequest,NextResponse} from 'next/server';
import {pool} from '@/packages/db/src';
import {digest} from '../crypto';
const socket=process.env.MAIA_STUDIO_ACCESS_TEST_SOCKET;
test('new accounts cannot use pages/APIs before verified email and card-backed trial, existing studios retain access',{skip:!socket},async t=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[A-Za-z0-9]+$/);
 const local=new Pool({host:socket,port:55449,database:'maia_forms_test',user:process.env.USER});
 const saved={...process.env};const keys=['STRIPE_SECRET_KEY','NEXT_PUBLIC_APP_URL','MAIA_TIERED_BILLING_STARTS_AT','MAIA_STRIPE_STARTER_PRICE_ID'];
 t.after(()=>{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}});
 try{
  assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,`${socket}/data`);
  await local.query(readFileSync('packages/db/staging/schema.sql','utf8'));
  t.mock.method(pool,'query',local.query.bind(local));t.mock.method(pool,'connect',local.connect.bind(local));
  Object.assign(process.env,{STRIPE_SECRET_KEY:'sk_test_synthetic',NEXT_PUBLIC_APP_URL:'http://localhost',MAIA_TIERED_BILLING_STARTS_AT:'2000-01-01T00:00:00Z',MAIA_STRIPE_STARTER_PRICE_ID:'price_base'});
  let now=Date.now();t.mock.method(Date,'now',()=>now);let active=false,hasCard=false,outage=false,reads=0;
  t.mock.method(globalThis,'fetch',async()=>{throw Error('Live provider calls blocked');});
  t.mock.method((Stripe as any).resources.Customers.prototype,'search',async({query}:{query:string})=>{reads++;if(outage)throw Error('Synthetic outage');const id=query.match(/:'([^']+)'/)![1];return {data:[{id:'cus_'+id,metadata:{maiaBillingStudio:id}}],has_more:false};});
  t.mock.method((Stripe as any).resources.Subscriptions.prototype,'list',async({customer}:{customer:string})=>({data:active?[{customer,status:'trialing',trial_end:Math.floor(now/1000)+3600,metadata:{maiaBillingStudio:customer.slice(4),maiaPlanCatalog:'tiered-2026-12',maiaPlan:'starter',maiaAiAddon:'false'},items:{data:[{quantity:1,price:{id:'price_base',active:true,livemode:false,unit_amount:3000,currency:'usd',recurring:{interval:'month',interval_count:1,usage_type:'licensed'}}}]},default_payment_method:hasCard?{type:'card',customer,livemode:false}:null}]:[],has_more:false}));
  t.mock.method((Stripe as any).resources.Customers.prototype,'retrieve',async()=>({invoice_settings:{default_payment_method:null}}));
  const {studioAccess}=await import('@/packages/billing/access.server');
  const {protectedRoute,protectedFormRoute}=await import('../server');const {GET:session}=await import('@/app/api/auth/session/route');
  let calls=0;const handler=protectedRoute(async()=>{calls++;return NextResponse.json({ok:true});});
  const form=protectedFormRoute(async()=>{calls++;return NextResponse.json({ok:true});});
  async function fixture(tracked:boolean){const org=randomUUID(),owner=randomUUID(),raw=randomUUID().replaceAll('-','').repeat(2);await local.query("INSERT INTO organizations(id,name,slug) VALUES($1::uuid,'Fixture',$1::text)",[org]);await local.query("INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,$3,'Owner','OWNER')",[owner,org,owner+'@example.test']);await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[owner]);await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[digest(raw),owner]);if(tracked)await local.query('INSERT INTO studio_email_verifications(organization_id,owner_id,email) VALUES($1,$2,$3)',[org,owner,owner+'@example.test']);return {org,owner,raw};}
  const legacy=await fixture(false),fresh=await fixture(true);
  const req=(who:typeof fresh,path:string,method='GET',body:unknown={})=>new NextRequest('http://localhost'+path,{method,headers:{origin:'http://localhost',cookie:'inkflow_session='+who.raw,'content-type':'application/json'},...(!['GET','HEAD'].includes(method)?{body:JSON.stringify(body)}:{})});
  assert.equal((await handler(req(legacy,'/api/dashboard'),{})).status,200);assert.equal(reads,0,'Legacy studio makes no Stripe access request');
  const sessionResponse=await session(req(fresh,'/api/auth/session'));assert.equal((await sessionResponse.json()).access.state,'verify_email');
  for(const p of ['/api/dashboard','/api/appointments','/api/clients','/api/invoices','/api/studio/config'])assert.equal((await handler(req(fresh,p),{})).status,403,p);
  await local.query('UPDATE studio_email_verifications SET verified_at=now() WHERE organization_id=$1',[fresh.org]);
  assert.equal((await studioAccess(fresh.org)).state,'checkout_required');
  assert.equal((await handler(req(fresh,'/api/appointments','POST'),{})).status,403);
  assert.equal((await handler(req(fresh,'/api/billing'),{})).status,200,'Checkout remains reachable');
  assert.equal((await handler(req(fresh,'/api/dashboard','GET'),{})).status,403,'Direct API GET cannot bypass');
  assert.equal((await form(req(fresh,'/api/import','POST'),{})).status,403,'Multipart cannot bypass');
  active=true;now+=6000;assert.equal((await studioAccess(fresh.org)).state,'checkout_required','Trial without a saved card is blocked');
  hasCard=true;now+=6000;assert.equal((await studioAccess(fresh.org)).state,'ready');assert.equal((await handler(req(fresh,'/api/dashboard'),{})).status,200);
  outage=true;now+=6000;assert.equal((await studioAccess(fresh.org)).state,'unavailable');assert.equal((await handler(req(fresh,'/api/clients'),{})).status,503,'Provider errors fail closed for new studios');
  assert.equal((await handler(req(legacy,'/api/dashboard'),{})).status,200,'Provider errors never lock out legacy studio');
  assert.equal((await local.query('SELECT count(*)::int n FROM messages')).rows[0].n,0);
 }finally{await local.end();}
});
