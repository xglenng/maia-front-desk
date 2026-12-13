import {BILLING_CATALOG_VERSION,BILLING_PLANS,AI_ADDON_MONTHLY_CENTS,isPlanId} from './plans';
import {billingConfiguration} from './policy';
import type Stripe from 'stripe';
export type PlanSummary={status:string;name:string|null;trialEnd:number|null;amountCents:number|null;currency:string|null;interval:string|null;intervalCount:number|null;cancelAtPeriodEnd:boolean;testMode:boolean};
export async function studioPlan(stripe:Stripe,organizationId:string):Promise<PlanSummary>{
 const empty={status:'not_subscribed',name:null,trialEnd:null,amountCents:null,currency:null,interval:null,intervalCount:null,cancelAtPeriodEnd:false,testMode:false};
 const customers=await stripe.customers.search({query:`metadata['maiaBillingStudio']:'${organizationId}'`,limit:2});
 if(customers.data.length>1||customers.has_more)throw Error('Ambiguous billing customer');
 if(!customers.data.length)return empty;
 const customer=customers.data[0];if(customer.metadata.maiaBillingStudio!==organizationId)throw Error('Billing customer scope mismatch');
 const subscriptions=await stripe.subscriptions.list({customer:customer.id,status:'all',limit:20,expand:['data.items.data.price.product']});
 if(subscriptions.has_more)throw Error('Subscription history needs review');
 const own=subscriptions.data.filter(row=>row.metadata.maiaBillingStudio===organizationId);
 const current=own.filter(row=>!['canceled','incomplete_expired'].includes(row.status));
 if(current.length>1)throw Error('Multiple current subscriptions');
 const subscription=current[0]||own[0];if(!subscription)return empty;
 const item=subscription.items.data[0];if(!item||subscription.items.has_more)throw Error('Plan needs review');
 let amountCents=item.price.unit_amount;let addonName:string|null=null;
 if(subscription.items.data.length!==1){
  const planId=subscription.metadata.maiaPlan;const config=billingConfiguration();const plan=BILLING_PLANS.find(p=>p.id===planId);
  const addon=subscription.items.data.find(i=>i.price.id===config.aiAddonPriceId);
  const base=plan&&subscription.items.data.find(i=>i.price.id===config.prices[plan.id]);
  if(subscription.items.data.length!==2||subscription.metadata.maiaPlanCatalog!==BILLING_CATALOG_VERSION||subscription.metadata.maiaAiAddon!=='true'||!isPlanId(planId)||planId==='premium'||!base||!addon||base.quantity!==1||addon.quantity!==1||base.price.unit_amount!==plan!.monthlyCents||addon.price.unit_amount!==AI_ADDON_MONTHLY_CENTS||subscription.items.data.some(i=>i.price.currency!=='usd'||i.price.recurring?.interval!=='month'||i.price.recurring.interval_count!==1))throw Error('Plan needs review');
  amountCents=plan!.monthlyCents+AI_ADDON_MONTHLY_CENTS;addonName=plan!.name+' + AI';
 }
 const product=item.price.product;
 return {status:subscription.status,name:addonName||(typeof product!=='string'&&!product.deleted?product.name:'Maia subscription'),trialEnd:subscription.trial_end,amountCents,currency:item.price.currency,interval:item.price.recurring?.interval||null,intervalCount:item.price.recurring?.interval_count||null,cancelAtPeriodEnd:subscription.cancel_at_period_end,testMode:!subscription.livemode};
}
