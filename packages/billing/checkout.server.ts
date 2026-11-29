import type Stripe from 'stripe';
import {NextResponse} from 'next/server';
import type {Identity} from '@/packages/auth/server';
import {pool} from '@/packages/db/src';
import {BILLING_PLANS,isPlanId,type PlanId} from './plans';
import {billingConfiguration,requestedTrial} from './policy';
const headers={'Cache-Control':'private, no-store'};

// Provider dependency is explicit so billing is tested without live calls.
export async function openSubscriptionCheckout(user:Identity,input:{promoCode?:string;plan?:PlanId},stripe:Stripe,config=billingConfiguration()) {
  const {origin}=config;
  const planId=input.plan??'starter';
  if(!isPlanId(planId))return NextResponse.json({error:'Choose a valid plan.'},{status:400,headers});
  const plan=BILLING_PLANS.find(item=>item.id===planId)!;
  const priceId=config.prices[planId];
  if(!config.enabled||!priceId)return NextResponse.json({error:'Subscription checkout is not configured yet.'},{status:503,headers});
  try { requestedTrial(input.promoCode,config.promoEnabled,Math.floor(Date.now()/1000)); }
  catch(error){return NextResponse.json({error:(error as Error).message},{status:400,headers});}
  const price = await stripe.prices.retrieve(priceId);
  if (price.livemode === config.testMode || !price.active || price.currency !== 'usd' ||
      price.unit_amount !== plan.monthlyCents || price.recurring?.interval !== 'month' ||
      price.recurring.interval_count !== 1 || price.recurring.usage_type !== 'licensed') {
    return NextResponse.json({ error: 'Trial pricing is unavailable.' }, { status: 503, headers });
  }

  const offer=input.promoCode?.trim().toUpperCase()||'';
  const lock = await pool.connect();
  const lockKey = `maia-trial:${user.organization_id}`;
  try {
    await lock.query('SELECT pg_advisory_lock(hashtextextended($1,0))', [lockKey]);
    const customers = await stripe.customers.search({
      query: `metadata['maiaBillingStudio']:'${user.organization_id}'`,
      limit: 2,
    });
    if (customers.data.length > 1) throw Error('Multiple billing customers');
    const customer = customers.data[0] ?? await stripe.customers.create({
      email:user.email,
      name:user.name,
      metadata: { maiaBillingStudio: user.organization_id },
    }, { idempotencyKey: lockKey });
    const destination=new URL('/settings/billing',origin);
    destination.searchParams.set('plan',planId);
    if(offer)destination.searchParams.set('offer',offer);
    const returnUrl=destination.href;

    const subscriptions = await stripe.subscriptions.list({ customer: customer.id, status: 'all', limit: 1 });
    if (subscriptions.data.length) {
      const portal = await stripe.billingPortal.sessions.create({ customer: customer.id, return_url: returnUrl, ...(config.portalConfigurationId?{configuration:config.portalConfigurationId}:{}) });
      return NextResponse.json({ url: portal.url }, { headers });
    }
    const sessions = await stripe.checkout.sessions.list({ customer: customer.id, limit: 100 });
    if(sessions.has_more)throw Error('Billing checkout history needs review');
    const existing = sessions.data.find(session => session.mode === 'subscription' && session.metadata?.maiaBillingStudio === user.organization_id);
    if (existing?.status === 'complete') throw Error('Trial checkout is still syncing');
    if (existing?.status === 'open' && existing.url) {
      if((existing.metadata?.maiaOffer||'')===offer&&(existing.metadata?.maiaPlan||'starter')===planId)return NextResponse.json({url:existing.url},{headers});
      // A changed selection must not leave an older payable checkout open.
      try{const expired=await stripe.checkout.sessions.expire(existing.id);if(expired.status!=='expired')throw Error('Checkout changed');}
      catch{return NextResponse.json({error:'The previous checkout changed. Refresh billing before trying again.'},{status:409,headers});}

    }
    const trial=requestedTrial(input.promoCode,config.promoEnabled,Math.floor(Date.now()/1000));
    if(trial.trial_end!==undefined){
      // Read directly rather than trusting search-index freshness on a retry.
      const current=await stripe.customers.retrieve(customer.id);
      if(current.deleted||current.metadata.maiaBillingStudio!==user.organization_id)throw Error('Billing customer scope changed');
      const previous=current.metadata.maiaIntroTrialEnd;
      if(previous){
        if(!/^\d+$/.test(previous))throw Error('Introductory offer needs review');
        trial.trial_end=Number(previous);
      }else{
        await stripe.customers.update(customer.id,{metadata:{maiaIntroTrialEnd:String(trial.trial_end)}},{idempotencyKey:`${lockKey}:intro-offer`});
      }
    }
    if(trial.trial_end!==undefined&&trial.trial_end<Date.now()/1000+48*60*60)return NextResponse.json({error:'This introductory offer needs review. Contact Maia support.'},{status:409,headers});

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customer.id,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: { maiaBillingStudio: user.organization_id, maiaOffer:offer,maiaPlan:planId },
      payment_method_collection:'always',
      subscription_data: { ...trial, trial_settings:{end_behavior:{missing_payment_method:'cancel'}}, metadata: { maiaBillingStudio: user.organization_id,maiaOffer:offer,maiaPlan:planId } },
      success_url: returnUrl,
      cancel_url: returnUrl,
    }, { idempotencyKey: `${lockKey}:checkout:${existing?.id ?? 'first'}:${planId}:${offer||'standard'}` });
    if (!session.url) throw Error('Missing trial checkout URL');
    return NextResponse.json({ url: session.url }, { headers });
  } finally {
    try {
      await lock.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [lockKey]);
      lock.release();
    } catch {
      lock.release(true);
    }
  }
}

