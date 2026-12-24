import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {Pool} from 'pg';
import sharp from 'sharp';
import {NextRequest} from 'next/server';
const socket=process.env.MAIA_LOGO_TEST_SOCKET;
test('logo previews enforce owner, origin, plan and tenant limits; only explicit saving changes the logo',{skip:!socket},async t=>{
 assert.match(socket!,/^\/private\/tmp\/maia-forms-[a-z0-9]+$/);
 process.env.DATABASE_URL=`postgresql://${process.env.USER}@localhost:55449/maia_forms_test?host=${encodeURIComponent(socket!)}`;
 process.env.MAIA_TIERED_BILLING_STARTS_AT='2000-01-01T00:00:00Z';process.env.OPENAI_API_KEY='synthetic-local-only';
 const local=new Pool({connectionString:process.env.DATABASE_URL});
 const {pool}=await import('@/packages/db/src');
 try{
  assert.equal((await local.query('SHOW data_directory')).rows[0].data_directory,socket+'/data');
  await local.query(readFileSync('packages/db/staging/schema.sql','utf8'));
  const cookies=['a','b','c','d'],orgs=[randomUUID(),randomUUID(),randomUUID()];
  for(let i=0;i<3;i++)await local.query("INSERT INTO organizations(id,name,slug) VALUES($1,'Synthetic logo studio',$2)",[orgs[i],orgs[i]]);
  for(let i=0;i<4;i++){
   const owner=randomUUID(),org=orgs[i===1?0:i===0?0:i-1];
   await local.query('INSERT INTO users(id,organization_id,email,name,role) VALUES($1,$2,$3,$4,$5)',[owner,org,`${i}@example.test`,'Synthetic',i===1?'ARTIST':'OWNER']);
   await local.query("INSERT INTO auth_credentials(user_id,password_hash) VALUES($1,'synthetic')",[owner]);
   await local.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash('sha256').update(cookies[i].repeat(64)).digest('hex'),owner]);
   if(i!==1){await local.query("INSERT INTO studio_email_verifications(organization_id,owner_id,email,verified_at) VALUES($1,$2,$3,now())",[org,owner,`${i}@example.test`]);await local.query("INSERT INTO studio_trials(organization_id,owner_id,plan_id,ai_addon,started_at,expires_at) VALUES($1,$2,'starter',$3,now(),now()+interval '30 days')",[org,owner,i!==2]);}
  }
  const png=await sharp({create:{width:256,height:256,channels:4,background:'#7766aa'}}).png().toBuffer();let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({data:[{b64_json:png.toString('base64')}]});});
  const {POST}=await import('../../../app/api/studio/logo/generate/route');
  const {POST:save}=await import('../../../app/api/studio/logo/route');
  const brief={businessName:'Test Studio',style:'Minimal',colors:'',details:''};
  const req=(cookie:string,body:unknown=brief,origin='http://localhost')=>new NextRequest('http://localhost/api/studio/logo/generate',{method:'POST',headers:{origin,cookie:`inkflow_session=${cookie.repeat(64)}`,'content-type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await POST(req('z'))).status,401);
  assert.equal((await POST(req('b'))).status,403);
  assert.equal((await POST(req('a',brief,'https://evil.example'))).status,403);
  assert.equal((await POST(req('c'))).status,403);
  assert.equal((await POST(req('a',{...brief,organizationId:orgs[1]}))).status,400);
  assert.equal(calls,0);
  const preview=await POST(req('a'));assert.equal(preview.status,200,await preview.clone().text());const image=(await preview.json()).image;
  assert.equal((await local.query('SELECT count(*)::int n FROM studio_logo_assets')).rows[0].n,0);
  assert.equal((await POST(req('a'))).status,200);assert.equal((await POST(req('a'))).status,200);assert.equal((await POST(req('a'))).status,429);assert.equal(calls,3);
  assert.equal((await POST(req('d'))).status,200);assert.equal(calls,4);
  const form=new FormData();form.set('logo',new File([Buffer.from(image.split(',')[1],'base64')],'logo.webp',{type:'image/webp'}));
  const saved=await save(new NextRequest('http://localhost/api/studio/logo',{method:'POST',headers:{origin:'http://localhost',cookie:`inkflow_session=${'a'.repeat(64)}`},body:form}));assert.equal(saved.status,201,await saved.clone().text());
  const rows=await local.query('SELECT organization_id,active FROM studio_logo_assets');assert.equal(rows.rows.length,1);assert.equal(rows.rows[0].organization_id,orgs[0]);assert.equal(rows.rows[0].active,true);
 }finally{await local.end();await pool.end();}
});
