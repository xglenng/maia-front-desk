import type Stripe from 'stripe';
import {NextResponse} from 'next/server';
import type {Identity} from '@/packages/auth/server';
import {pool} from '@/packages/db/src';
import {billingConfiguration,requestedTrial} from './policy';
const headers={'Cache-Control':'private, no-store'};

// Provider dependency is explicit so billing is tested without live calls.
export async function openSubscriptionCheckout(user:Identity,input:{promoCode?:string},stripe:Stripe,config=billingConfiguration()) {
  const {priceId,origin}=config;
  if(!config.enabled||!priceId)return NextResponse.json({error:'Subscription checkout is not configured yet.'},{status:503,headers});
  try { requestedTrial(input.promoCode,config.promoEnabled,Math.floor(Date.now()/1000)); }
  catch(error){return NextResponse.json({error:(error as Error).message},{status:400,headers});}
  const price = await stripe.prices.retrieve(priceId);
  if (price.livemode === config.testMode || !price.active || price.currency !== 'usd' ||
      price.unit_amount !== 6900 || price.recurring?.interval !== 'month' ||
      price.recurring.interval_count !== 1 || price.recurring.usage_type !== 'licensed') {
    return NextResponse.json({ error: 'Trial pricing is unavailable.' }, { status: 503, headers });
  }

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
    const returnUrl = new URL('/settings/billing', origin).href;

    const subscriptions = await stripe.subscriptions.list({ customer: customer.id, status: 'all', limit: 1 });
    if (subscriptions.data.length) {
      const portal = await stripe.billingPortal.sessions.create({ customer: customer.id, return_url: returnUrl, ...(config.portalConfigurationId?{configuration:config.portalConfigurationId}:{}) });
      return NextResponse.json({ url: portal.url }, { headers });
    }
    const sessions = await stripe.checkout.sessions.list({ customer: customer.id, limit: 100 });
    if(sessions.has_more)throw Error('Billing checkout history needs review');
    const existing = sessions.data.find(session => session.mode === 'subscription' && session.metadata?.maiaBillingStudio === user.organization_id);
    if (existing?.status === 'complete') throw Error('Trial checkout is still syncing');
    const offer=input.promoCode?.trim().toUpperCase()||'';
    if (existing?.status === 'open' && existing.url) {
      if((existing.metadata?.maiaOffer||'')!==offer)return NextResponse.json({error:'An existing checkout has a different offer. Complete it or contact support before changing offers.'},{status:409,headers});
      return NextResponse.json({ url: existing.url }, { headers });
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
      metadata: { maiaBillingStudio: user.organization_id, maiaOffer:offer },
      payment_method_collection:'always',
      subscription_data: { ...trial, trial_settings:{end_behavior:{missing_payment_method:'cancel'}}, metadata: { maiaBillingStudio: user.organization_id,maiaOffer:offer } },
      success_url: returnUrl,
      cancel_url: returnUrl,
    }, { idempotencyKey: `${lockKey}:checkout:${existing?.id ?? 'first'}:${offer||'standard'}` });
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

