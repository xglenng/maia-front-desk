import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {identity,sameOrigin} from '@/packages/auth/server';
import {platformAdmin} from '@/packages/usage/metrics';
import {issuePilotPass,PilotPassError} from '@/packages/billing/trials.server';
import {pool} from '@/packages/db/src';
const headers={'Cache-Control':'private, no-store'};
async function admin(request:NextRequest){const user=await identity(request,true);return user&&platformAdmin(user.id)?user:null;}
export async function GET(request:NextRequest){
 if(!await admin(request))return NextResponse.json({error:'Platform administrator access required.'},{status:403,headers});
 const org=z.string().uuid().safeParse(request.nextUrl.searchParams.get('organizationId'));if(!org.success)return NextResponse.json({error:'Choose a studio.'},{status:400,headers});
 const {rows}=await pool.query('SELECT id,plan_id,ai_addon,expires_at,redeemed_at,revoked_at FROM studio_pilot_passes WHERE organization_id=$1 ORDER BY created_at DESC LIMIT 20',[org.data]);return NextResponse.json({passes:rows},{headers});
}
export async function POST(request:NextRequest){
 const user=await admin(request);if(!user)return NextResponse.json({error:'Platform administrator access required.'},{status:403,headers});
 if(!sameOrigin(request))return NextResponse.json({error:'Invalid request origin.'},{status:403,headers});
 const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('ISSUE'),organizationId:z.string().uuid(),plan:z.enum(['starter','professional','premium']),aiAddon:z.boolean(),expiresAt:z.string().datetime()}),
 z.object({action:z.literal('REVOKE'),organizationId:z.string().uuid(),id:z.string().uuid()})]).safeParse(await request.json().catch(()=>null));
 if(!input.success)return NextResponse.json({error:'Check the pilot pass details.'},{status:400,headers});
 try{
  if(input.data.action==='ISSUE')return NextResponse.json(await issuePilotPass(user.id,input.data),{headers});
  const result=await pool.query('UPDATE studio_pilot_passes SET revoked_at=coalesce(revoked_at,now()) WHERE id=$1 AND organization_id=$2 RETURNING id',[input.data.id,input.data.organizationId]);return NextResponse.json(result.rowCount?{revoked:true}:{error:'Pass not found.'},{status:result.rowCount?200:404,headers});
 }catch(e){return NextResponse.json({error:e instanceof PilotPassError?e.message:'Unable to update pilot passes.'},{status:e instanceof PilotPassError?e.status:503,headers});}
}
