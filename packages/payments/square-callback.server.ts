import 'server-only';
import {NextRequest,NextResponse} from 'next/server';
import {eq,and} from 'drizzle-orm';
import {db,pool} from '@/packages/db/src';
import {artists,squarePaymentConnections,artistPaymentSettings} from '@/packages/db/src/schema';
import {digest} from '@/packages/auth/crypto';
import {encryptComplianceSecret} from '@/packages/compliance/secrets';
import {assertProcessorPayments} from './artist-settings.server';
import {SquareFinanceClient,squareInvoiceScopes} from './square-finance';
import {squareBaseUrl,squareRedirectUri} from '@/packages/scheduling/square/config';
import {parseSquareOAuthTokenResponse} from '@/packages/scheduling/square/oauth-token';
export async function completePaymentCallback(req:NextRequest,user:{id:string;organization_id:string;role:string}){
 const state=req.nextUrl.searchParams.get('state');if(!state||!/^[a-f0-9]{64}$/.test(state))return null;
 const result=await pool.query('DELETE FROM auth_oauth_states WHERE token_hash=$1 AND user_id=$2 AND organization_id=$3 RETURNING artist_id,expires_at',[digest('artist-square-payments:'+state),user.id,user.organization_id]);
 if(!result.rowCount)return null;const consumed=result.rows[0];
 const back=(status:string)=>new NextResponse(null,{status:303,headers:{Location:`/settings/payments?artistId=${consumed.artist_id}&squarePayments=${status}`}});
 if(user.role!=='OWNER'||new Date(consumed.expires_at).getTime()<=Date.now())return back('invalid-state');
 if(req.nextUrl.searchParams.has('error'))return back('denied');
 try{
  assertProcessorPayments();const code=req.nextUrl.searchParams.get('code');if(!code)throw Error('Missing code.');
  const [artist]=await db.select({id:artists.id}).from(artists).where(and(eq(artists.id,consumed.artist_id),eq(artists.organizationId,user.organization_id)));if(!artist)return back('invalid-state');
  const r=await fetch(squareBaseUrl()+'/oauth2/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},body:JSON.stringify({client_id:process.env.SQUARE_APPLICATION_ID,client_secret:process.env.SQUARE_APPLICATION_SECRET,code,grant_type:'authorization_code',redirect_uri:squareRedirectUri(req.nextUrl.origin)})});
  if(!r.ok)throw Error('Exchange failed.');const t=parseSquareOAuthTokenResponse(await r.json(),{merchantRequired:true});
  const status=await new SquareFinanceClient(t.accessToken).retrieveTokenStatus();if(status.merchant_id!==t.merchantId||!squareInvoiceScopes.every(s=>status.scopes?.includes(s)))throw Error('Payment scopes missing.');
  await db.transaction(async tx=>{
   const [c]=await tx.insert(squarePaymentConnections).values({organizationId:user.organization_id,artistId:artist.id,merchantId:t.merchantId!,environment:assertProcessorPayments(),accessTokenEncrypted:encryptComplianceSecret(t.accessToken),refreshTokenEncrypted:encryptComplianceSecret(t.refreshToken),expiresAt:t.expiresAt!,status:'CONNECTED'}).onConflictDoUpdate({target:[squarePaymentConnections.organizationId,squarePaymentConnections.artistId,squarePaymentConnections.merchantId,squarePaymentConnections.environment],set:{accessTokenEncrypted:encryptComplianceSecret(t.accessToken),refreshTokenEncrypted:encryptComplianceSecret(t.refreshToken),expiresAt:t.expiresAt!,status:'CONNECTED',updatedAt:new Date()}}).returning();
   await tx.insert(artistPaymentSettings).values({organizationId:user.organization_id,artistId:artist.id,processor:'SQUARE',squareConnectionId:c.id}).onConflictDoUpdate({target:artistPaymentSettings.artistId,set:{processor:'SQUARE',squareConnectionId:c.id,updatedAt:new Date()}});
  });return back('connected');
 }catch{console.error('Square payment-only authorization failed.');return back('failed');}
}
