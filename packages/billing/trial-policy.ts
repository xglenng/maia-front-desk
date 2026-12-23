import {planFeatures,type PlanId} from './plans';
export type LocalTrial={planId:PlanId;aiAddon:boolean;startedAt:string|null;expiresAt:string|null;checkoutStartedAt:string|null};
export type LocalGrant={source:'trial'|'pilot';planId:PlanId;aiAddon:boolean;endsAt:string};
export function trialGrant(trial:LocalTrial|null,now=Date.now()):LocalGrant|null{
 if(!trial?.startedAt||!trial.expiresAt||Date.parse(trial.startedAt)>now||Date.parse(trial.expiresAt)<=now)return null;
 return {source:'trial',planId:trial.planId,aiAddon:trial.aiAddon,endsAt:trial.expiresAt};
}
export function grantFeatures(grant:LocalGrant){return {...planFeatures(grant.planId,grant.aiAddon),planId:grant.planId,legacy:false};}
/** Preserve the original access end; never grant a second trial at checkout. */
export function localCheckoutTerms(expiresAt:string,now=Date.now()):{trial_end?:number;billing_cycle_anchor?:number;proration_behavior?:'none'}{
 const end=Math.floor(Date.parse(expiresAt)/1000),remaining=end-Math.floor(now/1000);
 if(remaining<=0)return {};
 // Checkout trial_end requires two days. For the final two days use Stripe's
 // documented no-proration anchor: no charge until the original access end.
 return remaining>=172800?{trial_end:end}:{billing_cycle_anchor:end,proration_behavior:'none'};
}
