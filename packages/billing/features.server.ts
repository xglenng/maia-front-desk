import 'server-only';
import {localTrialStatus} from './trials.server';
import {grantFeatures} from './trial-policy';
import type Stripe from 'stripe';
import {eq} from 'drizzle-orm';
import {db} from '@/packages/db/src';
import {organizations} from '@/packages/db/src/schema';
import {getStripe} from '@/packages/integrations/payments';
import {billingConfiguration} from './policy';
import {BILLING_CATALOG_VERSION} from './plans';
import {LEGACY_FEATURES,NO_PREMIUM_FEATURES,tieredBillingStartsAt,verifiedPlanFeatures,type StudioFeatures} from './features-policy';
const cache=new Map<string,{expires:number;value:Promise<StudioFeatures>}>();
export async function resolveStudioFeatures(stripe:Stripe,organizationId:string,createdAt:Date,config:ReturnType<typeof billingConfiguration>):Promise<StudioFeatures>{
 const cutoff=tieredBillingStartsAt(config.tieredStartsAt);if(!cutoff)return LEGACY_FEATURES;
 const legacy=createdAt<cutoff;
 const customers=await stripe.customers.search({query:`metadata['maiaBillingStudio']:'${organizationId}'`,limit:2},{timeout:4000,maxNetworkRetries:0});
 if(customers.data.length>1||customers.has_more)throw Error('Billing customer scope is ambiguous');
 const customer=customers.data[0];if(!customer)return legacy?LEGACY_FEATURES:NO_PREMIUM_FEATURES;
 if(customer.metadata.maiaBillingStudio!==organizationId)throw Error('Billing customer scope mismatch');
 const subscriptions=await stripe.subscriptions.list({customer:customer.id,status:'all',limit:100},{timeout:4000,maxNetworkRetries:0});
 if(subscriptions.has_more)throw Error('Subscription history needs review');
 const own=subscriptions.data.filter(s=>s.metadata.maiaBillingStudio===organizationId);
 const current=own.filter(s=>!['canceled','incomplete_expired'].includes(s.status));
 if(current.length>1)throw Error('Multiple current subscriptions');
 if(current[0]&&current[0].metadata.maiaPlanCatalog!==BILLING_CATALOG_VERSION)return legacy&&!current[0].metadata.maiaPlanCatalog?LEGACY_FEATURES:NO_PREMIUM_FEATURES;
 const tiered=current[0]||own.filter(s=>s.metadata.maiaPlanCatalog===BILLING_CATALOG_VERSION).sort((a,b)=>b.created-a.created)[0];
 if(!tiered)return legacy?LEGACY_FEATURES:NO_PREMIUM_FEATURES;
 return verifiedPlanFeatures(tiered,organizationId,config.prices,config.testMode,Date.now(),config.aiAddonPriceId);
}
export async function studioFeatures(organizationId:string):Promise<StudioFeatures>{
 const config=billingConfiguration();
 const local=await localTrialStatus(organizationId);
 if(local.grant){
  if(local.trial?.checkoutStartedAt&&config.enabled){try{const paid=await resolveStudioFeatures(getStripe(),organizationId,new Date(),config);if(paid.planId)return paid;}catch{}}
  return grantFeatures(local.grant);
 }
 if(local.trial&&!local.trial.startedAt)return NO_PREMIUM_FEATURES;
 if(!tieredBillingStartsAt(config.tieredStartsAt))return local.trial?NO_PREMIUM_FEATURES:LEGACY_FEATURES;
 if(!/^[a-f0-9-]{36}$/i.test(organizationId))return NO_PREMIUM_FEATURES;
 const key=JSON.stringify([organizationId,config.testMode,config.prices,config.aiAddonPriceId,config.tieredStartsAt]);const prior=cache.get(key);
 if(prior&&prior.expires>Date.now())return prior.value;
 if(cache.size>1000)for(const [id,item]of cache)if(item.expires<=Date.now())cache.delete(id);
 const value=(async()=>{const [organization]=await db.select({createdAt:organizations.createdAt}).from(organizations).where(eq(organizations.id,organizationId));if(!organization)return NO_PREMIUM_FEATURES;return resolveStudioFeatures(getStripe(),organizationId,organization.createdAt,config);})().catch(()=>NO_PREMIUM_FEATURES);
 cache.set(key,{expires:Date.now()+30_000,value});return value;
}
export function invalidateStudioFeatures(organizationId:string){for(const key of cache.keys())if(JSON.parse(key)[0]===organizationId)cache.delete(key);}
export async function requireStudioFeature(organizationId:string,feature:'consentForms'|'aiReplies'){
 if(!(await studioFeatures(organizationId))[feature])throw Error(feature==='consentForms'?'Consent forms require a Professional or Premium subscription.':'AI replies require a Premium subscription.');
}
