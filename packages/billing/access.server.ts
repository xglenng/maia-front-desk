import 'server-only';
import {localTrialStatus} from './trials.server';
import type Stripe from 'stripe';
import {studioEmailStatus} from '@/packages/auth/email-verification.server';
import {getStripe} from '@/packages/integrations/payments';
import {billingConfiguration} from './policy';
import {verifiedPlanFeatures} from './features-policy';
import {type StudioAccess} from './access-policy';
export {setupApi} from './access-policy';
export class StudioAccessRequired extends Error{
 constructor(public access:StudioAccess){super(access.state==='verify_email'?'Verify your studio owner email to continue.':access.state==='unavailable'?'Unable to confirm your subscription. Please retry.':'Your trial has ended. Subscribe or redeem an invited pilot pass to continue using Maia.');}
}
export async function subscriptionHasCard(stripe:Stripe,organizationId:string,config=billingConfiguration()){
 if(!config.enabled)return false;
 const customers=await stripe.customers.search({query:`metadata['maiaBillingStudio']:'${organizationId}'`,limit:2},{timeout:4000,maxNetworkRetries:0});
 if(customers.data.length>1||customers.has_more)throw Error('Ambiguous billing customer');
 const customer=customers.data[0];if(!customer)return false;
 if(customer.metadata.maiaBillingStudio!==organizationId)throw Error('Billing customer mismatch');
 const subscriptions=await stripe.subscriptions.list({customer:customer.id,status:'all',limit:100,expand:['data.default_payment_method']},{timeout:4000,maxNetworkRetries:0});
 if(subscriptions.has_more)throw Error('Ambiguous subscriptions');
 const current=subscriptions.data.filter(s=>!['canceled','incomplete_expired'].includes(s.status));
 if(current.length!==1)return false;
 const sub=current[0];
 const subscriber=typeof sub.customer==='string'?sub.customer:sub.customer?.id;
 if(subscriber!==customer.id)return false;
 if(!verifiedPlanFeatures(sub,organizationId,config.prices,config.testMode,Date.now(),config.aiAddonPriceId).planId)return false;
 let method=sub.default_payment_method;
 if(!method){
  const saved=await stripe.customers.retrieve(customer.id,{expand:['invoice_settings.default_payment_method']},{timeout:4000,maxNetworkRetries:0});
  if(saved.deleted)return false;
  method=saved.invoice_settings.default_payment_method;
 }
 if(typeof method==='string')method=await stripe.paymentMethods.retrieve(method,{}, {timeout:4000,maxNetworkRetries:0});
 const owner=typeof method?.customer==='string'?method.customer:method?.customer?.id;
 return Boolean(method&&method.type==='card'&&owner===customer.id&&method.livemode!==config.testMode);
}
const cache=new Map<string,{until:number;value:Promise<StudioAccess>}>();
export async function studioAccess(organizationId:string):Promise<StudioAccess>{
 try{
  const email=await studioEmailStatus(organizationId);
  if(!email.required)return {state:'ready',next:'/',legacy:true};
  if(!email.verified)return {state:'verify_email',next:'/verify-email'};
  const local=await localTrialStatus(organizationId);
  if(local.grant)return {state:'ready',next:'/',grant:local.grant};
  const config=billingConfiguration(),key=JSON.stringify([organizationId,config.testMode,config.prices,config.aiAddonPriceId,config.tieredStartsAt]);
  const old=cache.get(key);if(old&&old.until>Date.now())return old.value;
  if(cache.size>1000)for(const [k,v]of cache)if(v.until<=Date.now())cache.delete(k);
  const value=(async():Promise<StudioAccess>=>config.enabled&&await subscriptionHasCard(getStripe(),organizationId,config)?{state:'ready',next:'/'}:local.trial?{state:'trial_expired',next:'/settings/billing',readOnly:true}:{state:'checkout_required',next:'/settings/billing/card'})().catch(():StudioAccess=>({state:'unavailable',next:'/settings/billing/card'}));
  cache.set(key,{until:Date.now()+5000,value});return value;
 }catch{return {state:'unavailable',next:'/settings/billing/card'};}
}
export async function requireStudioAccess(organizationId:string){const access=await studioAccess(organizationId);if(access.state!=='ready')throw new StudioAccessRequired(access);}
