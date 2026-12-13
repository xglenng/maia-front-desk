import 'server-only';
import {createHash} from 'node:crypto';
import type Stripe from 'stripe';
import {pool} from '@/packages/db/src';
import {billingConfiguration} from './policy';
import {verifiedPlanFeatures} from './features-policy';
import {invalidateStudioFeatures} from './features.server';
import {AI_ADDON_MONTHLY_CENTS} from './plans';
export class AddonError extends Error {constructor(message:string,public status=409){super(message);}}
export async function starterAiAddon(org:string,stripe:Stripe,confirmation?:string,config=billingConfiguration()){
 const lock=await pool.connect(),key='maia-trial:'+org;
 try{
  await lock.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[key]);
  const customers=await stripe.customers.search({query:`metadata['maiaBillingStudio']:'${org}'`,limit:2});
  if(customers.has_more||customers.data.length!==1)throw new AddonError('An existing Starter subscription is required.');
  const customer=customers.data[0];
  if(customer.metadata.maiaBillingStudio!==org||customer.livemode===config.testMode)throw new AddonError('Billing account could not be verified.');
  const history=await stripe.subscriptions.list({customer:customer.id,status:'all',limit:100});
  const current=history.data.filter(s=>!['canceled','incomplete_expired'].includes(s.status));
  if(history.has_more||current.length!==1)throw new AddonError('Your subscription needs review before changing it.');
  const sub=current[0],customerId=typeof sub.customer==='string'?sub.customer:sub.customer.id;
  const features=verifiedPlanFeatures(sub,org,config.prices,config.testMode,Date.now(),config.aiAddonPriceId);
  if(customerId!==customer.id||sub.livemode===config.testMode||features.planId!=='starter'||features.legacy)throw new AddonError('This purchase is available for current Starter subscriptions.');
  if(sub.cancel_at_period_end||sub.cancel_at||sub.schedule||sub.pending_update)throw new AddonError('Resolve your scheduled subscription change before adding AI.');
  const billingAt=sub.status==='trialing'?sub.trial_end:sub.items.data[0]?.current_period_end;
  if(!billingAt||billingAt*1000<=Date.now())throw new AddonError('Refresh billing to check your next payment date.');
  const hash=createHash('sha256').update(JSON.stringify([org,sub.id,sub.status,sub.trial_end,billingAt,sub.items.data.map(i=>[i.id,i.price.id,i.quantity]),sub.metadata])).digest('hex');
  const summary={state:features.aiReplies?'included':'review',testMode:config.testMode,plan:'starter',addonMonthlyCents:AI_ADDON_MONTHLY_CENTS,totalMonthlyCents:8000,billingAt:new Date(billingAt*1000).toISOString(),trial:sub.status==='trialing',confirmation:hash};
  if(!confirmation||features.aiReplies)return summary;
  if(confirmation!==hash)throw new AddonError('Your subscription changed. Reload this review before confirming.');
  if(!config.aiAddonPriceId)throw new AddonError('AI add-on is not configured.',503);
  const extra=await stripe.prices.retrieve(config.aiAddonPriceId);
  if(!extra.active||extra.livemode===config.testMode||extra.currency!=='usd'||extra.unit_amount!==AI_ADDON_MONTHLY_CENTS||extra.recurring?.interval!=='month'||extra.recurring.interval_count!==1||extra.recurring.usage_type!=='licensed')throw new AddonError('AI add-on pricing is unavailable.',503);
  const updated=await stripe.subscriptions.update(sub.id,{items:[{price:extra.id,quantity:1}],metadata:{...sub.metadata,maiaAiAddon:'true'},proration_behavior:'none',payment_behavior:'error_if_incomplete'},{idempotencyKey:`maia-starter-ai:${org}:${hash}`});
  const after=verifiedPlanFeatures(updated,org,config.prices,config.testMode,Date.now(),config.aiAddonPriceId);
  if(!after.aiReplies||after.consentForms||updated.trial_end!==sub.trial_end)throw new AddonError('Your update is processing. Refresh billing before trying again.');
  invalidateStudioFeatures(org);
  return {...summary,state:'included'};
 }finally{try{await lock.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[key]);lock.release();}catch{lock.release(true);}}
}
