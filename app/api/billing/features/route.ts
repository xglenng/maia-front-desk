import {NextRequest,NextResponse} from 'next/server';
import {identity,protectedRoute} from '@/packages/auth/server';
import {studioFeatures} from '@/packages/billing/features.server';
export const GET=protectedRoute(async(request:NextRequest)=>{
 const user=(await identity(request))!;
 return NextResponse.json({features:await studioFeatures(user.organization_id)},{headers:{'Cache-Control':'private, no-store'}});
},false);
