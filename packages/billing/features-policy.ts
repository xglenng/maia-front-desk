import {BILLING_CATALOG_VERSION,BILLING_PLANS,AI_ADDON_MONTHLY_CENTS,isPlanId,planFeatures,type PlanId} from './plans';
export type StudioFeatures={consentForms:boolean;aiReplies:boolean;planId:PlanId|null;legacy:boolean};
export const LEGACY_FEATURES:StudioFeatures={consentForms:true,aiReplies:true,planId:null,legacy:true};
export const NO_PREMIUM_FEATURES:StudioFeatures={consentForms:false,aiReplies:false,planId:null,legacy:false};
export function tieredBillingStartsAt(value:string|undefined){if(!value||!/^\d{4}-\d{2}-\d{2}T.*Z$/.test(value))return null;const time=Date.parse(value);return Number.isFinite(time)?new Date(time):null;}
export function verifiedPlanFeatures(subscription:{status:string;trial_end?:number|null;metadata:Record<string,string>;items:{has_more?:boolean;data:Array<{quantity?:number;price:{id:string;active:boolean;livemode:boolean;currency:string;unit_amount:number|null;recurring?:{interval:string;interval_count:number;usage_type?:string}|null}}>}},organizationId:string,prices:Record<PlanId,string|undefined>,testMode:boolean,now=Date.now(),aiAddonPriceId?:string):StudioFeatures{
 if(subscription.metadata.maiaBillingStudio!==organizationId||subscription.metadata.maiaPlanCatalog!==BILLING_CATALOG_VERSION||!isPlanId(subscription.metadata.maiaPlan))return NO_PREMIUM_FEATURES;
 if(!['active','trialing'].includes(subscription.status)||subscription.status==='trialing'&&(!subscription.trial_end||subscription.trial_end*1000<=now))return NO_PREMIUM_FEATURES;
 const id=subscription.metadata.maiaPlan,plan=BILLING_PLANS.find(p=>p.id===id)!;
 const addon=subscription.metadata.maiaAiAddon==='true';
 if(subscription.metadata.maiaAiAddon&&!['true','false'].includes(subscription.metadata.maiaAiAddon))return NO_PREMIUM_FEATURES;
 if(addon&&id==='premium'||subscription.items.has_more||subscription.items.data.length!==(addon?2:1))return NO_PREMIUM_FEATURES;
 const valid=(item:typeof subscription.items.data[number]|undefined,expectedId:string|undefined,amount:number)=>Boolean(item&&item.quantity===1&&expectedId&&item.price.id===expectedId&&item.price.livemode!==testMode&&item.price.currency==='usd'&&item.price.unit_amount===amount&&item.price.recurring?.interval==='month'&&item.price.recurring.interval_count===1&&item.price.recurring.usage_type==='licensed');
 const base=subscription.items.data.find(item=>item.price.id===prices[id]);
 if(!valid(base,prices[id],plan.monthlyCents))return NO_PREMIUM_FEATURES;
 if(addon&&!valid(subscription.items.data.find(item=>item.price.id===aiAddonPriceId),aiAddonPriceId,AI_ADDON_MONTHLY_CENTS))return NO_PREMIUM_FEATURES;
 return {...planFeatures(id,addon),planId:id,legacy:false};
}
