import {NextRequest, NextResponse} from 'next/server';
import {z} from 'zod';
import {identity, protectedRoute} from '@/packages/auth/server';
import {db} from '@/packages/db/src';
import {accessibleRequest} from '@/packages/waivers/request-access.server';
import {connectRequestToInbox} from '@/packages/waivers/request-inbox.server';

async function post(request:NextRequest, {params}:{params:Promise<{id:string}>}) {
  const user = await identity(request);
  if (!user) return NextResponse.json({error:'Sign in required.'},{status:401});
  const {id} = await params;
  if (!z.string().uuid().safeParse(id).success || !await accessibleRequest(user,id)) return NextResponse.json({error:'Request not found.'},{status:404});
  try {
    const linked = await db.transaction(tx=>connectRequestToInbox(tx,user.organization_id,id));
    return NextResponse.json(linked,{headers:{'Cache-Control':'private, no-store'}});
  } catch { return NextResponse.json({error:'Unable to prepare the inbox conversation. Refresh and try again.'},{status:503}); }
}
export const POST = protectedRoute(post);
