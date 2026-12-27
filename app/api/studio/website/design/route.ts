import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {eq,and} from 'drizzle-orm';
import {identity,sameOrigin} from '@/packages/auth/server';
import {requireStudioAccess,StudioAccessRequired} from '@/packages/billing/access.server';
import {studioFeatures} from '@/packages/billing/features.server';
import {db,pool} from '@/packages/db/src';
import {organizations,studioWebsiteDesigns} from '@/packages/db/src/schema';
import {boundedBody} from '@/packages/waivers/bounded-body';
import {websiteColors,websiteDesignSchema} from '@/packages/studio/website-design';
import {websiteDesignRecord} from '@/packages/studio/website-design.server';
import {generateWebsiteDesign} from '@/packages/studio/website-design-generation';
export const runtime='nodejs';export const maxDuration=60;
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const mutation=z.discriminatedUnion('action',[
 z.object({action:z.literal('GENERATE'),version:z.number().int().min(0),colors:websiteColors,ideas:z.string().trim().max(400)}).strict(),
 z.object({action:z.literal('SAVE_DRAFT'),version:z.number().int().min(0),design:websiteDesignSchema}).strict(),
 z.object({action:z.literal('PUBLISH'),version:z.number().int().min(1),reviewed:z.literal(true)}).strict(),
]);
async function view(organizationId:string){const [record,[org],features]=await Promise.all([websiteDesignRecord(organizationId),db.select({slug:organizations.slug,industries:organizations.industries}).from(organizations).where(eq(organizations.id,organizationId)).limit(1),studioFeatures(organizationId)]);return {draft:record?.draft||null,published:record?.published||null,version:record?.version||0,slug:org?.slug,industries:org?.industries||[],aiEnabled:features.aiReplies};}
export async function GET(request:NextRequest){const user=await identity(request);if(!user)return reply({error:'Sign in required.'},401);if(user.role!=='OWNER')return reply({error:'Only the studio owner can manage the website design.'},403);try{await requireStudioAccess(user.organization_id);return reply(await view(user.organization_id));}catch(error){return reply({error:error instanceof StudioAccessRequired?error.message:'Website design settings are temporarily unavailable.'},error instanceof StudioAccessRequired?403:503);}}
export async function POST(request:NextRequest){
 const user=await identity(request);if(!user)return reply({error:'Sign in required.'},401);if(user.role!=='OWNER')return reply({error:'Only the studio owner can manage the website design.'},403);if(!sameOrigin(request))return reply({error:'Invalid request origin.'},403);
 try{
  await requireStudioAccess(user.organization_id);
  let input;try{input=mutation.safeParse(JSON.parse((await boundedBody(request,8192)).toString('utf8')));}catch{return reply({error:'Enter valid design settings.'},400);}if(!input.success)return reply({error:'Choose up to three valid colors and valid design settings.'},400);
  const values=input.data;const current=await websiteDesignRecord(user.organization_id);if((current?.version||0)!==values.version)return reply({error:'The website design changed. Reload before editing or publishing.'},409);
  if(values.action==='PUBLISH'){
   if(!websiteDesignSchema.safeParse(current?.draft).success)return reply({error:'Prepare and preview a design before publishing.'},409);
   const saved=await db.update(studioWebsiteDesigns).set({published:current!.draft,publishedAt:new Date(),version:values.version+1,updatedAt:new Date()}).where(and(eq(studioWebsiteDesigns.organizationId,user.organization_id),eq(studioWebsiteDesigns.version,values.version))).returning();
   if(!saved.length)return reply({error:'The design changed. Reload and preview again.'},409);
  }else{
   let design=values.action==='SAVE_DRAFT'?values.design:null;
   if(values.action==='GENERATE'){
    if(!(await studioFeatures(user.organization_id)).aiReplies)return reply({error:'AI website generation requires an AI-enabled plan or add-on. You can still choose colors manually.'},403);
    if(!process.env.OPENAI_API_KEY)return reply({error:'AI website generation is temporarily unavailable.'},503);
    const limit=await pool.query(`INSERT INTO auth_login_attempts(key,attempts,reset_at) VALUES($1,1,now()+interval '24 hours') ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN auth_login_attempts.reset_at<=now() THEN 1 ELSE LEAST(auth_login_attempts.attempts+1,4) END,reset_at=CASE WHEN auth_login_attempts.reset_at<=now() THEN now()+interval '24 hours' ELSE auth_login_attempts.reset_at END RETURNING attempts`,['studio-website-generation:'+user.organization_id]);
    if(Number(limit.rows[0]?.attempts||4)>3)return reply({error:'You have used today’s three AI design previews. Try again in 24 hours.'},429);
    const [org]=await db.select({name:organizations.name,publicName:organizations.publicName,industries:organizations.industries}).from(organizations).where(eq(organizations.id,user.organization_id));
    design=await generateWebsiteDesign({businessName:org.publicName||org.name,industries:org.industries,colors:values.colors,ideas:values.ideas});
   }
   if(current){const updated=await db.update(studioWebsiteDesigns).set({draft:design,version:values.version+1,updatedAt:new Date()}).where(and(eq(studioWebsiteDesigns.organizationId,user.organization_id),eq(studioWebsiteDesigns.version,values.version))).returning();if(!updated.length)return reply({error:'The design changed. Reload before saving.'},409);}
   else{const created=await db.insert(studioWebsiteDesigns).values({organizationId:user.organization_id,draft:design,version:1}).onConflictDoNothing().returning();if(!created.length)return reply({error:'The design changed. Reload before saving.'},409);}
  }
  return reply(await view(user.organization_id));
 }catch(error){if(error instanceof StudioAccessRequired)return reply({error:error.message},403);return reply({error:'Unable to complete the website design request. Reload to check its latest status.'},503);}
}
