import {NextRequest,NextResponse} from 'next/server';
import {identity} from '@/packages/auth/server';
import {platformAdmin} from '@/packages/usage/metrics';
export async function GET(request:NextRequest){const user=await identity(request, true);return NextResponse.json({allowed:Boolean(user&&platformAdmin(user.id))},{headers:{'Cache-Control':'private, no-store'}});}
