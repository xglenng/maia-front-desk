import {NextRequest,NextResponse} from 'next/server';
import {identity,protectedRoute} from '@/packages/auth/server';
import {getStripe} from '@/packages/integrations/payments';
import {AddonError,starterAiAddon} from '@/packages/billing/ai-addon.server';
const headers={'Cache-Control':'private, no-store'};
async function handle(request:NextRequest){
 try{
  const user=(await identity(request))!;
  let confirmation:string|undefined;
  if(request.method==='POST'){const body=await request.json();if(typeof body.confirmation!=='string'||!/^[a-f0-9]{64}$/.test(body.confirmation))return NextResponse.json({error:'Review the AI add-on before confirming.'},{status:400,headers});confirmation=body.confirmation;}
  return NextResponse.json(await starterAiAddon(user.organization_id,getStripe(),confirmation),{headers});
 }catch(error){return NextResponse.json({error:error instanceof AddonError?error.message:'Unable to update your subscription. Refresh billing and try again.'},{status:error instanceof AddonError?error.status:503,headers});}
}
export const GET=protectedRoute(handle,true);
export const POST=protectedRoute(handle,true);
