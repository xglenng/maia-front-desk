import {NextRequest,NextResponse} from 'next/server';
import {identity,sameOrigin} from '@/packages/auth/server';
import {requireStudioAccess,StudioAccessRequired} from '@/packages/billing/access.server';
import {studioFeatures} from '@/packages/billing/features.server';
import {reserveLogoPreview} from '@/packages/studio/logo-limit.server';
import {boundedBody} from '@/packages/waivers/bounded-body';
import {generateLogo,logoBriefSchema} from '@/packages/studio/logo-generation';
export const runtime='nodejs';
export const maxDuration=150;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:NextRequest){
 const user=await identity(request);
 if(!user)return json({error:'Sign in required.'},401);
 if(user.role!=='OWNER')return json({error:'Only the studio owner can generate a logo.'},403);
 if(!sameOrigin(request))return json({error:'Invalid request origin.'},403);
 try{
  await requireStudioAccess(user.organization_id);
  if(!(await studioFeatures(user.organization_id)).aiReplies)return json({error:'Logo generation requires an AI-enabled plan or AI add-on.'},403);
  let input;
  try{input=logoBriefSchema.safeParse(JSON.parse((await boundedBody(request,4096)).toString('utf8')));}catch{return json({error:'Enter a valid logo design brief.'},400);}
  if(!input.success)return json({error:'Enter a business name and valid design preferences.'},400);
  const key=process.env.OPENAI_API_KEY;
  if(!key)return json({error:'Logo generation is temporarily unavailable.'},503);
  // Reserve attempts before provider work; durable and atomic across all app instances.
  // Failed attempts count too, preventing repeated expensive provider requests.
  if(!await reserveLogoPreview(user.organization_id))return json({error:'You have used today’s three logo previews. Try again in 24 hours.'},429);
  return json(await generateLogo(input.data,key));
 }catch(error){
  if(error instanceof StudioAccessRequired)return json({error:error.message},403);
  return json({error:'Unable to generate a logo right now. Please try again later. Your current logo has not changed.'},503);
 }
}
