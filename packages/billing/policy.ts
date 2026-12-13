import {tieredBillingStartsAt} from './features-policy';
import {BILLING_PLANS,BILLING_TRIAL_DAYS,type PlanId} from './plans';
export const THREE_MONTH_CODE = 'MAIA3MONTHS';
export function billingConfiguration(env: Record<string,string|undefined> = process.env) {
  const key=env.STRIPE_SECRET_KEY??'';
  const testMode=/^(sk|rk)_test_/.test(key);
  const liveMode=/^(sk|rk)_live_/.test(key);
  const priceId=env.MAIA_STRIPE_PRICE_ID || (testMode?env.MAIA_STRIPE_TRIAL_TEST_PRICE_ID:undefined);
  const prices:Record<PlanId,string|undefined>={starter:env.MAIA_STRIPE_STARTER_PRICE_ID||priceId,professional:env.MAIA_STRIPE_PROFESSIONAL_PRICE_ID,premium:env.MAIA_STRIPE_PREMIUM_PRICE_ID};
  let origin='';
  try { const url=new URL(env.MAIA_BILLING_APP_URL||env.NEXT_PUBLIC_APP_URL||''); if(!url.username&&!url.password&&(url.protocol==='https:'||(testMode&&url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname))))origin=url.origin; } catch {}
  const publishableKey=env.MAIA_BILLING_PUBLISHABLE_KEY||env.STRIPE_PUBLISHABLE_KEY||'';
  const embeddedAvailable=(testMode?/^pk_test_[A-Za-z0-9]+$/:/^pk_live_[A-Za-z0-9]+$/).test(publishableKey);
  const tieredStartsAt=env.MAIA_TIERED_BILLING_STARTS_AT;
  return {publishableKey,embeddedAvailable,tieredStartsAt,aiAddonPriceId:env.MAIA_STRIPE_AI_ADDON_PRICE_ID,enabled:Boolean(tieredBillingStartsAt(tieredStartsAt)&&Object.values(prices).some(Boolean)&&origin&&(testMode||(liveMode&&env.MAIA_BILLING_ENABLED==='true'))),testMode,priceId:prices.starter,prices,origin,portalConfigurationId:env.MAIA_STRIPE_PORTAL_CONFIGURATION_ID,promoEnabled:false};
}
export function threeMonthTrialEnd(startSeconds:number) {
  const start=new Date(startSeconds*1000),end=new Date(start);
  const day=end.getUTCDate();end.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()+3);
  const last=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate();
  end.setUTCDate(Math.min(day,last));
  return Math.floor(end.getTime()/1000);
}
export function requestedTrial(promoCode:string|undefined,promoEnabled:boolean,customerCreated:number) {
  if(promoCode?.trim())throw Error('Offer codes are unavailable for these plans. New subscriptions include a 30-day free trial.');
  return {trial_period_days:BILLING_TRIAL_DAYS};
}

export function availablePlans(config:ReturnType<typeof billingConfiguration>){return BILLING_PLANS.map(plan=>({...plan,available:config.enabled&&Boolean(config.prices[plan.id])}));}
