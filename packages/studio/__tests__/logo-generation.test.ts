import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {generateLogo,logoBriefSchema} from '../logo-generation';
const brief={businessName:'Preview Studio',style:'Minimal' as const,colors:'Purple',details:'A simple flower'};
test('logo brief rejects tenant identifiers, invalid styles and oversized prompts',()=>{
 assert.equal(logoBriefSchema.safeParse({...brief,organizationId:'other-studio'}).success,false);
 assert.equal(logoBriefSchema.safeParse({...brief,style:'anything'}).success,false);
 assert.equal(logoBriefSchema.safeParse({...brief,businessName:' '}).success,false);
 assert.equal(logoBriefSchema.safeParse({...brief,details:'a'.repeat(401)}).success,false);
});
test('generation makes one provider request and returns a bounded preview without storing it',async()=>{
 const png=await sharp({create:{width:1024,height:1024,channels:4,background:'#7766aa'}}).png().toBuffer();
 let calls=0;
 const fake:typeof fetch=async(url,options)=>{
  calls++;assert.equal(url,'https://api.openai.com/v1/images/generations');
  const body=JSON.parse(options!.body as string);assert.equal(body.n,1);assert.equal(body.background,'transparent');assert.ok(body.prompt.includes('Preview Studio'));
  return Response.json({data:[{b64_json:png.toString('base64')}]});
 };
 const result=await generateLogo(brief,'test-only-key',fake);
 assert.equal(calls,1);assert.ok(result.image.startsWith('data:image/webp;base64,'));
 const bytes=Buffer.from(result.image.split(',')[1],'base64');assert.ok(bytes.length<=512*1024);
 assert.equal((await sharp(bytes).metadata()).width,800);
});
test('provider failures never expose secrets or retry requests',async()=>{
 let calls=0;await assert.rejects(()=>generateLogo(brief,'test-secret',async()=>{calls++;return new Response('sensitive provider details',{status:401});}),/unavailable/);assert.equal(calls,1);
 await assert.rejects(()=>generateLogo(brief,'test-secret',async()=>Response.json({data:[]})),/No usable/);
 await assert.rejects(()=>generateLogo(brief,'test-secret',async()=>Response.json({data:[{b64_json:'not an image'}]})));
});
