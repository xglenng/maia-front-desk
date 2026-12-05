import 'server-only';
import {and,eq} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {artistPaymentSettings,squarePaymentConnections,studioPaymentAccounts} from '@/packages/db/src/schema';
import {decryptComplianceSecret,encryptComplianceSecret} from '@/packages/compliance/secrets';
import {assertSquarePaymentsEnabled} from './square-policy';
import {squareInvoiceScopes,SquareFinanceClient} from './square-finance';
import {squareBaseUrl} from '@/packages/scheduling/square/config';
import {parseSquareOAuthTokenResponse} from '@/packages/scheduling/square/oauth-token';
import {counterCardConfiguration} from '@/packages/checkout/card-config.server';
import {stripeAccountReady} from '@/packages/integrations/stripe-connect-policy';
export function processorChoiceEnabled(){return process.env.MAIA_ARTIST_PAYMENT_PROCESSORS_ENABLED==='true';}
export function assertProcessorPayments(){if(!processorChoiceEnabled())throw Error('Artist processor setup is unavailable.');return assertSquarePaymentsEnabled();}
export async function artistProcessor(org:string,artist:string){
 if(!processorChoiceEnabled())return null;
 return (await db.select().from(artistPaymentSettings).where(and(eq(artistPaymentSettings.organizationId,org),eq(artistPaymentSettings.artistId,artist))).limit(1))[0]||null;
}
export async function stripeInvoicesReady(org:string){
 try{const {livemode}=counterCardConfiguration();const [a]=await db.select().from(studioPaymentAccounts).where(eq(studioPaymentAccounts.organizationId,org));return Boolean(a&&a.livemode===livemode&&stripeAccountReady({charges_enabled:a.chargesEnabled,payouts_enabled:a.payoutsEnabled,details_submitted:a.detailsSubmitted}));}catch{return false;}
}
export async function squarePaymentConnection(org:string,artist:string,id:string){
 assertProcessorPayments();
 const [c]=await db.select().from(squarePaymentConnections).where(and(eq(squarePaymentConnections.id,id),eq(squarePaymentConnections.organizationId,org),eq(squarePaymentConnections.artistId,artist),eq(squarePaymentConnections.status,'CONNECTED'),eq(squarePaymentConnections.environment,assertProcessorPayments()))).limit(1);
 if(!c)throw Error('Reconnect the original Square account in payment settings.');return c;
}
export async function paymentAccessToken(c:typeof squarePaymentConnections.$inferSelect){
 assertProcessorPayments();if(c.environment!==assertProcessorPayments()||c.status!=='CONNECTED')throw Error('Square account is unavailable.');
 if(c.expiresAt.getTime()>Date.now()+60000)return decryptComplianceSecret(c.accessTokenEncrypted);
 const response=await fetch(`${squareBaseUrl()}/oauth2/token`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json'},body:JSON.stringify({client_id:process.env.SQUARE_APPLICATION_ID,client_secret:process.env.SQUARE_APPLICATION_SECRET,grant_type:'refresh_token',refresh_token:decryptComplianceSecret(c.refreshTokenEncrypted)})});
 if(!response.ok)throw Error('Reconnect Square to refresh payment access.');
 const token=parseSquareOAuthTokenResponse(await response.json(),{merchantRequired:false});if(token.merchantId&&token.merchantId!==c.merchantId)throw Error('Square merchant changed.');
 const saved=await db.update(squarePaymentConnections).set({accessTokenEncrypted:encryptComplianceSecret(token.accessToken),refreshTokenEncrypted:encryptComplianceSecret(token.refreshToken),expiresAt:token.expiresAt,updatedAt:new Date()}).where(and(eq(squarePaymentConnections.id,c.id),eq(squarePaymentConnections.organizationId,c.organizationId),eq(squarePaymentConnections.artistId,c.artistId),eq(squarePaymentConnections.status,'CONNECTED'),eq(squarePaymentConnections.updatedAt,c.updatedAt))).returning({id:squarePaymentConnections.id});
 if(!saved.length)throw Error('Square connection changed. Refresh and retry.');return token.accessToken;
}
export async function paymentClient(c:typeof squarePaymentConnections.$inferSelect){
 const client=new SquareFinanceClient(await paymentAccessToken(c));const status=await client.retrieveTokenStatus();
 if(status.merchant_id!==c.merchantId||!squareInvoiceScopes.every(s=>status.scopes?.includes(s)))throw Error('Reconnect Square and authorize invoices and refunds.');return client;
}
export async function artistInvoiceBinding(org:string,artist:string){
 const setting=await artistProcessor(org,artist);
 if(setting?.processor==='SQUARE'){
  const c=await squarePaymentConnection(org,artist,setting.squareConnectionId!);
  if(!c.locationId)throw Error('Choose a Square location in payment settings.');
  return {paymentProcessor:'SQUARE',squareConnectionId:c.id,squareMerchantId:c.merchantId,squareLocationId:c.locationId,squareEnvironment:c.environment};
 }
 if(!await stripeInvoicesReady(org))throw Error('Finish Stripe setup in payment settings.');
 return {paymentProcessor:'STRIPE',squareConnectionId:null,squareMerchantId:null,squareLocationId:null,squareEnvironment:null};
}
