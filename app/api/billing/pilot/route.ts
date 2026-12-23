import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {identity,protectedRoute} from '@/packages/auth/server';
import {redeemPilotPass,PilotPassError} from '@/packages/billing/trials.server';
import {invalidateStudioFeatures} from '@/packages/billing/features.server';
export const POST=protectedRoute(async(request:NextRequest)=>{
 const user=(await identity(request))!;
 const body=z.object({code:z.string().trim().max(100),organizationId:z.string().optional()}).strict().safeParse(await request.json());
 if(!body.success)return NextResponse.json({error:'Enter your invited pilot pass.'},{status:400});
 try{const result=await redeemPilotPass(user.organization_id,user.id,body.data.code);invalidateStudioFeatures(user.organization_id);return NextResponse.json(result);}
 catch(e){return NextResponse.json({error:e instanceof PilotPassError?e.message:'Unable to redeem this pass.'},{status:e instanceof PilotPassError?e.status:503});}
},true);
