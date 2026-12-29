import {NextRequest,NextResponse} from 'next/server';
import sharp from 'sharp';
import {z} from 'zod';
import {eq,and,ne,sql} from 'drizzle-orm';
import {identity,sameOrigin} from '@/packages/auth/server';
import {requireStudioAccess,StudioAccessRequired} from '@/packages/billing/access.server';
import {studioFeatures} from '@/packages/billing/features.server';
import {db,pool} from '@/packages/db/src';
import {organizations,studioWebsiteDesigns} from '@/packages/db/src/schema';
import {boundedBody} from '@/packages/waivers/bounded-body';
import {websiteColors,websiteDesignSchema} from '@/packages/studio/website-design';
import {bookingAliasMatch,unpackPublishedDesign,websiteDesignRecord} from '@/packages/studio/website-design.server';
import {generateWebsiteDesign} from '@/packages/studio/website-design-generation';
export const runtime='nodejs';export const maxDuration=60;
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const mutation=z.discriminatedUnion('action',[
 z.object({action:z.literal('PREPARE_COVER'),image:z.string().max(2_800_000).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).strict(),
 z.object({action:z.literal('GENERATE'),version:z.number().int().min(0),colors:websiteColors,ideas:z.string().trim().max(400)}).strict(),
 z.object({action:z.literal('SAVE_DRAFT'),version:z.number().int().min(0),design:websiteDesignSchema}).strict(),
 z.object({action:z.literal('PUBLISH'),version:z.number().int().min(1),reviewed:z.literal(true)}).strict(),
]);
async function view(organizationId:string){const [record,[org],features]=await Promise.all([websiteDesignRecord(organizationId),db.select({slug:organizations.slug,name:organizations.name,publicName:organizations.publicName,industries:organizations.industries}).from(organizations).where(eq(organizations.id,organizationId)).limit(1),studioFeatures(organizationId)]);return {draft:record?.draft||null,published:unpackPublishedDesign(record?.published).design,version:record?.version||0,slug:org?.slug,name:org?.publicName||org?.name,industries:org?.industries||[],aiEnabled:features.aiReplies};}
export async function GET(request:NextRequest){const user=await identity(request);if(!user)return reply({error:'Sign in required.'},401);if(user.role!=='OWNER')return reply({error:'Only the studio owner can manage the website design.'},403);try{await requireStudioAccess(user.organization_id);return reply(await view(user.organization_id));}catch(error){return reply({error:error instanceof StudioAccessRequired?error.message:'Website design settings are temporarily unavailable.'},error instanceof StudioAccessRequired?403:503);}}
export async function POST(request:NextRequest){
 const user=await identity(request);if(!user)return reply({error:'Sign in required.'},401);if(user.role!=='OWNER')return reply({error:'Only the studio owner can manage the website design.'},403);if(!sameOrigin(request))return reply({error:'Invalid request origin.'},403);
 try{
  await requireStudioAccess(user.organization_id);
  let input;try{input=mutation.safeParse(JSON.parse((await boundedBody(request,2_810_000)).toString('utf8')));}catch{return reply({error:'Enter valid design settings.'},400);}if(!input.success)return reply({error:'Choose up to three valid colors and valid design settings.'},400);
  const values=input.data;
  if(values.action==='PREPARE_COVER'){
   try{
    const image=sharp(Buffer.from(values.image,'base64'),{limitInputPixels:20_000_000,failOn:'warning',animated:false});
    const meta=await image.metadata();
    if(!meta.format||!['jpeg','png','webp'].includes(meta.format))throw Error();
    const bytes=await image.rotate().resize({width:1600,height:1000,fit:'inside',withoutEnlargement:true}).webp({quality:68}).toBuffer();
    const cover=`data:image/webp;base64,${bytes.toString('base64')}`;
    if(cover.length>400_000) return reply({error:'Choose a smaller cover image.'},400);
    return reply({cover});
   }catch{return reply({error:'Choose a valid JPEG, PNG, or WebP cover image.'},400);}
  }
  const current=await websiteDesignRecord(user.organization_id);if((current?.version||0)!==values.version)return reply({error:'The website design changed. Reload before editing or publishing.'},409);
  if(values.action==='PUBLISH'){
   const parsed=websiteDesignSchema.safeParse(current?.draft);
   if(!parsed.success)return reply({error:'Prepare and preview a design before publishing.'},409);
   const design=parsed.data;
   const result=await db.transaction(async tx=>{
    if(design.bookingSlug){
     await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'maia-booking-alias:'+design.bookingSlug}))`);
     const [taken]=await tx.select({id:studioWebsiteDesigns.organizationId}).from(studioWebsiteDesigns)
      .where(and(ne(studioWebsiteDesigns.organizationId,user.organization_id),bookingAliasMatch(design.bookingSlug))).limit(1);
     if(taken)return 'taken';
    }
    const previous=unpackPublishedDesign(current?.published);
    const aliases=[...new Set([...previous.aliases,...(previous.design?.bookingSlug?[previous.design.bookingSlug]:[])])];
    const published={...design,...(aliases.length?{bookingAliases:aliases}:{})};
    const saved=await tx.update(studioWebsiteDesigns).set({published,publishedAt:new Date(),version:values.version+1,updatedAt:new Date()}).where(and(eq(studioWebsiteDesigns.organizationId,user.organization_id),eq(studioWebsiteDesigns.version,values.version))).returning();
    return saved.length?'saved':'changed';
   });
   if(result==='taken')return reply({error:'That booking URL is already taken. Choose another slug and preview again.'},409);
   if(result==='changed')return reply({error:'The design changed. Reload and preview again.'},409);
  }else{
   let design=values.action==='SAVE_DRAFT'?values.design:null;
   if(design?.cover?.startsWith('data:')){
    try {
     const bytes=Buffer.from(design.cover.split(',')[1],'base64');
     const image=sharp(bytes,{limitInputPixels:1_600_000,failOn:'warning',animated:false});
     const metadata=await image.metadata();
     if(metadata.format!=='webp'||(metadata.pages??1)>1)throw Error();
     await image.stats();
    } catch { return reply({error:'Upload a valid cover photo before saving.'},400); }
   }
   if(values.action==='GENERATE'){
    if(!(await studioFeatures(user.organization_id)).aiReplies)return reply({error:'AI website generation requires an AI-enabled plan or add-on. You can still choose colors manually.'},403);
    if(!process.env.OPENAI_API_KEY)return reply({error:'AI website generation is temporarily unavailable.'},503);
    const limit=await pool.query(`INSERT INTO auth_login_attempts(key,attempts,reset_at) VALUES($1,1,now()+interval '24 hours') ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN auth_login_attempts.reset_at<=now() THEN 1 ELSE LEAST(auth_login_attempts.attempts+1,4) END,reset_at=CASE WHEN auth_login_attempts.reset_at<=now() THEN now()+interval '24 hours' ELSE auth_login_attempts.reset_at END RETURNING attempts`,['studio-website-generation:'+user.organization_id]);
    if(Number(limit.rows[0]?.attempts||4)>3)return reply({error:'You have used today’s three AI design previews. Try again in 24 hours.'},429);
    const [org]=await db.select({name:organizations.name,publicName:organizations.publicName,industries:organizations.industries}).from(organizations).where(eq(organizations.id,user.organization_id));
    const existing=websiteDesignSchema.safeParse(current?.draft||unpackPublishedDesign(current?.published).design);
    const generated=await generateWebsiteDesign({businessName:org.publicName||org.name,industries:org.industries,colors:values.colors,ideas:values.ideas});
    design={...(existing.success?existing.data:{}),...generated};
   }
   if(current){const updated=await db.update(studioWebsiteDesigns).set({draft:design,version:values.version+1,updatedAt:new Date()}).where(and(eq(studioWebsiteDesigns.organizationId,user.organization_id),eq(studioWebsiteDesigns.version,values.version))).returning();if(!updated.length)return reply({error:'The design changed. Reload before saving.'},409);}
   else{const created=await db.insert(studioWebsiteDesigns).values({organizationId:user.organization_id,draft:design,version:1}).onConflictDoNothing().returning();if(!created.length)return reply({error:'The design changed. Reload before saving.'},409);}
  }
  return reply(await view(user.organization_id));
 }catch(error){if(error instanceof StudioAccessRequired)return reply({error:error.message},403);return reply({error:'Unable to complete the website design request. Reload to check its latest status.'},503);}
}
