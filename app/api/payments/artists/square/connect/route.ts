import {squarePaymentSetupPath} from '@/packages/payments/setup-return';
import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {eq,and} from 'drizzle-orm';
import {identity,protectedRoute} from '@/packages/auth/server';
import {db,pool} from '@/packages/db/src';
import {artists} from '@/packages/db/src/schema';
import {token,digest} from '@/packages/auth/crypto';
import {assertProcessorPayments} from '@/packages/payments/artist-settings.server';
import {squareInvoiceScopes} from '@/packages/payments/square-finance';
import {squareBaseUrl,squareRedirectUri,squareOAuthSession} from '@/packages/scheduling/square/config';
async function get(req:NextRequest){
 try{assertProcessorPayments();}catch{return NextResponse.json({error:'Square payment setup is unavailable.'},{status:503});}
 const id=z.string().uuid().safeParse(req.nextUrl.searchParams.get('artistId'));if(!id.success)return NextResponse.json({error:'Choose an artist.'},{status:400});
 const user=(await identity(req))!;const [a]=await db.select({id:artists.id}).from(artists).where(and(eq(artists.id,id.data),eq(artists.organizationId,user.organization_id)));
 if(!a)return NextResponse.json({error:'Artist not found.'},{status:404});
 const callback=new URL(squareRedirectUri(req.nextUrl.origin));
 const callbackOrigin=callback.origin;
 // Render terminates TLS before Next receives the request; compare the public Host, not the internal protocol.
 const requestHost=(req.headers.get('host')||req.nextUrl.host).toLowerCase();
 if(callback.host.toLowerCase()!==requestHost){const fromSetup=req.nextUrl.searchParams.get('onboardingStep')==='payments'&&req.nextUrl.searchParams.get('onboardingItem')==='payments';return NextResponse.redirect(new URL(squarePaymentSetupPath(a.id,fromSetup),callbackOrigin));}
 const state=token();await pool.query("INSERT INTO auth_oauth_states(token_hash,user_id,organization_id,artist_id,expires_at) VALUES($1,$2,$3,$4,now()+interval '10 minutes')",[digest('artist-square-payments:'+state),user.id,user.organization_id,a.id]);
 const u=new URL(squareBaseUrl()+'/oauth2/authorize');const session=squareOAuthSession();if(session)u.searchParams.set('session',session);u.searchParams.set('client_id',process.env.SQUARE_APPLICATION_ID!);u.searchParams.set('response_type','code');u.searchParams.set('state',state);u.searchParams.set('scope',squareInvoiceScopes.join(' '));u.searchParams.set('redirect_uri',squareRedirectUri(req.nextUrl.origin));return NextResponse.redirect(u);
}
export const GET=protectedRoute(get,true);
