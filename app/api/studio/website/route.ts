import {NextRequest,NextResponse} from 'next/server';
import {identity,protectedSettingsRoute} from '@/packages/auth/server';
import {db} from '@db/index';
import {organizations} from '@db/schema';
import {eq} from 'drizzle-orm';
import {invoicePublicOrigin} from '@/packages/invoices/public-origin';
import {studioWebsiteUrl} from '@/packages/studio/website-link';
async function get(request:NextRequest){
 const user=await identity(request);
 if(!user)return NextResponse.json({error:'Sign in required.'},{status:401});
 const [organization]=await db.select({slug:organizations.slug}).from(organizations).where(eq(organizations.id,user.organization_id)).limit(1);
 if(!organization?.slug)return NextResponse.json({error:'Studio website is not configured.'},{status:404});
 return NextResponse.redirect(studioWebsiteUrl(invoicePublicOrigin(),organization.slug,request.nextUrl.searchParams));
}
export const GET=protectedSettingsRoute(get,false);
