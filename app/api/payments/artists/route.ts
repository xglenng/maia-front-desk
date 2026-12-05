import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {and,eq,desc} from 'drizzle-orm';
import {squareEnvironment} from '@/packages/scheduling/square/config';
import {identity,protectedRoute} from '@/packages/auth/server';
import {db} from '@/packages/db/src';
import {artists,artistPaymentSettings,squarePaymentConnections} from '@/packages/db/src/schema';
import {artistProcessor,assertProcessorPayments,paymentClient,processorChoiceEnabled,squarePaymentConnection,stripeInvoicesReady} from '@/packages/payments/artist-settings.server';
const headers={'Cache-Control':'private, no-store'};
async function get(req:NextRequest){
 if(!processorChoiceEnabled())return NextResponse.json({enabled:false},{headers});
 const u=(await identity(req))!;
 const list=await db.select({id:artists.id,displayName:artists.displayName}).from(artists).where(eq(artists.organizationId,u.organization_id));
 const id=req.nextUrl.searchParams.get('artistId');if(!id)return NextResponse.json({enabled:true,artists:list},{headers});
 if(!z.string().uuid().safeParse(id).success||!list.some(a=>a.id===id))return NextResponse.json({error:'Artist not found.'},{status:404,headers});
 const setting=await artistProcessor(u.organization_id,id);const [c]=await db.select().from(squarePaymentConnections).where(and(eq(squarePaymentConnections.organizationId,u.organization_id),eq(squarePaymentConnections.artistId,id),setting?.squareConnectionId?eq(squarePaymentConnections.id,setting.squareConnectionId):undefined)).orderBy(desc(squarePaymentConnections.updatedAt)).limit(1);
 let locations:Array<{id:string;name:string}>=[],squareError='';
 if(c){try{locations=(await (await paymentClient(c)).listLocations()).map(l=>({id:l.id,name:l.name}));}catch{squareError='Reconnect Square to authorize invoices and refunds.';}}
 return NextResponse.json({enabled:true,environment:squareEnvironment(),processor:setting?.processor||'STRIPE',stripeReady:await stripeInvoicesReady(u.organization_id),square:c?{id:c.id,merchantId:c.merchantId,environment:c.environment,locationId:c.locationId,ready:c.status==='CONNECTED'&&!!c.locationId&&locations.some(l=>l.id===c.locationId)&&!squareError}:null,locations,squareError},{headers});
}
const input=z.object({organizationId:z.string().uuid().optional(),artistId:z.string().uuid(),processor:z.enum(['STRIPE','SQUARE']),connectionId:z.string().uuid().optional(),locationId:z.string().min(1).max(100).optional()}).strict();
async function post(req:NextRequest){
 const p=input.safeParse(await req.json());if(!p.success)return NextResponse.json({error:'Choose an artist and processor.'},{status:400,headers});
 const u=(await identity(req))!;const {artistId,processor}=p.data;
 if(!processorChoiceEnabled())return NextResponse.json({error:'Artist payment settings are unavailable.'},{status:503,headers});
 const [a]=await db.select({id:artists.id}).from(artists).where(and(eq(artists.id,artistId),eq(artists.organizationId,u.organization_id)));if(!a)return NextResponse.json({error:'Artist not found.'},{status:404,headers});
 try{
  let connectionId:string|null=null;
  if(processor==='SQUARE'){
   assertProcessorPayments();if(!p.data.connectionId||!p.data.locationId)throw Error('Select the connected Square account and location.');
   const c=await squarePaymentConnection(u.organization_id,artistId,p.data.connectionId);
   const locations=await (await paymentClient(c)).listLocations();if(!locations.some(l=>l.id===p.data.locationId))throw Error('Choose an active location from this Square account.');
   await db.update(squarePaymentConnections).set({locationId:p.data.locationId,updatedAt:new Date()}).where(and(eq(squarePaymentConnections.id,c.id),eq(squarePaymentConnections.organizationId,u.organization_id),eq(squarePaymentConnections.artistId,artistId)));
   connectionId=c.id;
  }else if(!await stripeInvoicesReady(u.organization_id))throw Error('Finish Stripe setup before selecting Stripe.');
  await db.insert(artistPaymentSettings).values({organizationId:u.organization_id,artistId,processor,squareConnectionId:connectionId}).onConflictDoUpdate({target:artistPaymentSettings.artistId,set:{processor,squareConnectionId:connectionId,updatedAt:new Date()}});
  return NextResponse.json({ok:true,processor},{headers});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Unable to save payment settings.'},{status:409,headers});}
}
export const GET=protectedRoute(get,true);
export const POST=protectedRoute(post,true);
