import 'server-only';
import {and,eq} from 'drizzle-orm';
import {db,pool} from '@/packages/db/src';
import {appointments,payments,schedulingConnections,users} from '@/packages/db/src/schema';
import {squareAccessToken} from '@/packages/scheduling/square/credentials';
import {SquareFinanceClient,squareKey} from './square-finance';
import {assertSquarePaymentsEnabled,requireSquarePaymentScopes} from './square-policy';
import {artistProcessor,paymentClient,squarePaymentConnection} from './artist-settings.server';
export class SquareDepositBindingError extends Error {}
export async function depositSquareContext(org:string,artist:string,binding?:typeof payments.$inferSelect){
 const environment=assertSquarePaymentsEnabled();
 let connectionId=binding?.squareConnectionId||null;
 if(!binding){const setting=await artistProcessor(org,artist);if(setting?.processor==='SQUARE')connectionId=setting.squareConnectionId;}
 if(connectionId){
  const c=await squarePaymentConnection(org,artist,connectionId);
  const location=binding?.squareLocationId||c.locationId;
  if(!location||(binding&&(binding.squareMerchantId!==c.merchantId||binding.squareEnvironment!==c.environment)))throw new SquareDepositBindingError('Square deposit binding mismatch.');
  return {client:await paymentClient(c),id:c.id,externalAccountId:c.merchantId,locationId:location};
 }
 const [c]=await db.select().from(schedulingConnections).where(and(eq(schedulingConnections.organizationId,org),eq(schedulingConnections.artistId,artist),eq(schedulingConnections.provider,'SQUARE'),eq(schedulingConnections.status,'CONNECTED'))).limit(1);
 if(!c?.locationId||!c.squarePaymentsAuthorized||c.squareEnvironment!==environment||(binding&&(binding.squareMerchantId!==c.externalAccountId||binding.squareLocationId!==c.locationId||binding.squareEnvironment!==environment)))throw new SquareDepositBindingError('The studio owner must authorize Square payments.');
 const client=new SquareFinanceClient(await squareAccessToken(c));requireSquarePaymentScopes(await client.retrieveTokenStatus(),c.externalAccountId);
 return {client,id:null,externalAccountId:c.externalAccountId,locationId:c.locationId};
}
export async function newAppointmentProcessor(org:string,artist:string,fallback:string){
 if(fallback==='VENMO_MANUAL')return fallback;return (await artistProcessor(org,artist))?.processor||fallback;
}
export async function reconcileSquareDepositRefund(paymentId:string){
 const [p]=await db.select().from(payments).where(and(eq(payments.id,paymentId),eq(payments.provider,'square')));if(!p||!p.providerPaymentIntentId)throw Error('Square payment not found.');
 const [a]=await db.select().from(appointments).where(and(eq(appointments.id,p.appointmentId),eq(appointments.organizationId,p.organizationId)));if(!a)throw Error('Appointment not found.');
 const {client}=await depositSquareContext(p.organizationId,a.artistId,p);const remote=await client.retrievePayment(p.providerPaymentIntentId);
 if(remote.id!==p.providerPaymentIntentId||remote.order_id!==p.providerCheckoutSessionId||remote.location_id!==p.squareLocationId||remote.status!=='COMPLETED'||remote.amount_money?.amount!==p.amountCents||remote.amount_money.currency!==p.currency.toUpperCase())throw Error('Square refund payment mismatch.');
 if(remote.refunded_money&&remote.refunded_money.currency!==p.currency.toUpperCase())throw Error('Square refund currency mismatch.');
 let refunded=Number(remote.refunded_money?.amount||0),status=refunded===p.amountCents?'REFUNDED':refunded>0?'REFUND_REVIEW':p.status;
 if(!Number.isSafeInteger(refunded)||refunded<p.refundedCents||refunded>p.amountCents)throw Error('Refund total needs review.');
 if(p.providerRefundId){const r=await client.getRefund(p.providerRefundId);if(r.id!==p.providerRefundId||r.payment_id!==remote.id||r.amount_money.amount!==p.amountCents||r.amount_money.currency!==p.currency.toUpperCase()||(r.location_id&&r.location_id!==p.squareLocationId))throw Error('Square refund reference mismatch.');if(r.status==='PENDING'){status='REFUND_PENDING';refunded=p.refundedCents;}else if(['FAILED','REJECTED'].includes(r.status))status='REFUND_REVIEW';else if(r.status!=='COMPLETED')throw Error('Square refund status needs review.');}
 await db.transaction(async tx=>{
  await tx.execute(sql`SELECT id FROM payments WHERE id=${p.id} AND organization_id=${p.organizationId} FOR UPDATE`);
  const [current]=await tx.select().from(payments).where(and(eq(payments.id,p.id),eq(payments.organizationId,p.organizationId)));
  if(current.status==='REFUNDED'&&status!=='REFUNDED')return;
  if(refunded<current.refundedCents)return;
  await tx.update(payments).set({status,refundedCents:refunded,updatedAt:new Date()}).where(and(eq(payments.id,p.id),eq(payments.organizationId,p.organizationId)));
  if(p.purpose==='DEPOSIT')await tx.update(appointments).set({depositStatus:status,updatedAt:new Date()}).where(and(eq(appointments.id,p.appointmentId),eq(appointments.organizationId,p.organizationId)));
 });return {status};
}
import {sql} from 'drizzle-orm';
export async function refundSquareDeposit(org:string,appointmentId:string,paymentId:string,userId:string){
 const [owner]=await db.select({id:users.id}).from(users).where(and(eq(users.id,userId),eq(users.organizationId,org),eq(users.role,'OWNER')));if(!owner)throw Error('Owner access required.');
 const lock=await pool.connect();try{
  await lock.query('SELECT pg_advisory_lock(hashtextextended($1,0))',['square-refund:'+paymentId]);
  let [p]=await db.select().from(payments).where(and(eq(payments.id,paymentId),eq(payments.appointmentId,appointmentId),eq(payments.organizationId,org),eq(payments.provider,'square')));
  if(!p||!p.providerPaymentIntentId||!['PAID','REFUND_PENDING','REFUNDED'].includes(p.status))throw Error('Verified Square payment not found.');
  if(p.status==='REFUNDED')return {status:'REFUNDED'};
  const [a]=await db.select().from(appointments).where(and(eq(appointments.id,appointmentId),eq(appointments.organizationId,org)));if(!a)throw Error('Appointment not found.');
  const {client}=await depositSquareContext(org,a.artistId,p);const remote=await client.retrievePayment(p.providerPaymentIntentId);
  if(remote.id!==p.providerPaymentIntentId||remote.order_id!==p.providerCheckoutSessionId||remote.location_id!==p.squareLocationId||remote.status!=='COMPLETED'||remote.amount_money?.amount!==p.amountCents||remote.amount_money.currency!==p.currency.toUpperCase())throw Error('Square payment mismatch.');
  if(p.providerRefundId)return reconcileSquareDepositRefund(p.id);
  if(p.status==='PAID'&&Number(remote.refunded_money?.amount||0)>0)throw Error('Square payment already has a refund; refresh before retrying.');
  await db.transaction(async tx=>{
   await tx.update(payments).set({status:'REFUND_PENDING',refundRequestedByUserId:p.refundRequestedByUserId||userId,refundRequestedAt:p.refundRequestedAt||new Date(),updatedAt:new Date()}).where(and(eq(payments.id,p.id),eq(payments.organizationId,org)));
   if(p.purpose==='DEPOSIT')await tx.update(appointments).set({depositStatus:'REFUND_PENDING',updatedAt:new Date()}).where(and(eq(appointments.id,appointmentId),eq(appointments.organizationId,org)));
  });
  const result=await client.call<{refund:{id:string;payment_id:string;amount_money:{amount:number;currency:string}}}>('/v2/refunds',{idempotency_key:squareKey('deposit-full-refund',p.id),payment_id:p.providerPaymentIntentId,amount_money:{amount:p.amountCents,currency:p.currency.toUpperCase()},reason:'Appointment deposit refund'});
  const r=result.refund;if(!r?.id||r.payment_id!==p.providerPaymentIntentId||r.amount_money.amount!==p.amountCents||r.amount_money.currency!==p.currency.toUpperCase())throw Error('Square refund response mismatch.');
  await db.update(payments).set({providerRefundId:r.id,updatedAt:new Date()}).where(and(eq(payments.id,p.id),eq(payments.organizationId,org)));
  return reconcileSquareDepositRefund(p.id);
 }finally{await lock.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',['square-refund:'+paymentId]).catch(()=>{});lock.release();}
}
