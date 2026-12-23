import {localCheckoutTerms} from './trial-policy';
import type Stripe from 'stripe';
import {NextResponse} from 'next/server';
import type {Identity} from '@/packages/auth/server';
import {pool} from '@/packages/db/src';
import {BILLING_PLANS,BILLING_CATALOG_VERSION,AI_ADDON_MONTHLY_CENTS,isPlanId,type PlanId} from './plans';
import {billingConfiguration,requestedTrial} from './policy';
const headers={'Cache-Control':'private, no-store'};

// Provider dependency is explicit so billing is tested without live calls.
export async function openSubscriptionCheckout(user:Identity,input:{promoCode?:string;plan?:PlanId;aiAddon?:boolean;embedded?:boolean},stripe:Stripe,config=billingConfiguration()) {
  const {origin}=config;
  const embedded=input.embedded===true;
  if(embedded&&!config.embeddedAvailable)return NextResponse.json({error:'Secure card setup is not configured yet.'},{status:503,headers});
  const planId=input.plan??'starter';
  if(!isPlanId(planId))return NextResponse.json({error:'Choose a valid plan.'},{status:400,headers});
  const plan=BILLING_PLANS.find(item=>item.id===planId)!;
  const priceId=config.prices[planId];
  const aiAddon=input.aiAddon===true;
  if(aiAddon&&planId==='premium')return NextResponse.json({error:'Premium already includes AI.'},{status:400,headers});
  if(aiAddon&&!config.aiAddonPriceId)return NextResponse.json({error:'AI add-on checkout is not configured yet.'},{status:503,headers});
  if(!config.enabled||!priceId)return NextResponse.json({error:'Subscription checkout is not configured yet.'},{status:503,headers});
  try { requestedTrial(input.promoCode,config.promoEnabled,Math.floor(Date.now()/1000)); }
  catch(error){return NextResponse.json({error:(error as Error).message},{status:400,headers});}
  const price = await stripe.prices.retrieve(priceId);
  if (price.livemode === config.testMode || !price.active || price.currency !== 'usd' ||
      price.unit_amount !== plan.monthlyCents || price.recurring?.interval !== 'month' ||
      price.recurring.interval_count !== 1 || price.recurring.usage_type !== 'licensed') {
    return NextResponse.json({ error: 'Trial pricing is unavailable.' }, { status: 503, headers });
  }

  if(aiAddon){
    const extra=await stripe.prices.retrieve(config.aiAddonPriceId!);
    if(!extra.active||extra.livemode===config.testMode||extra.currency!=='usd'||extra.unit_amount!==AI_ADDON_MONTHLY_CENTS||extra.recurring?.interval!=='month'||extra.recurring.interval_count!==1||extra.recurring.usage_type!=='licensed')return NextResponse.json({error:'AI add-on pricing is unavailable.'},{status:503,headers});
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
    if(customer.metadata.maiaBillingStudio!==user.organization_id)throw Error('Billing customer scope mismatch');
    const destination=new URL('/settings/billing',origin);
    destination.searchParams.set('plan',planId);
    if(aiAddon)destination.searchParams.set('ai','1');
    if(offer)destination.searchParams.set('offer',offer);
    const returnUrl=destination.href;

    const subscriptions = await stripe.subscriptions.list({ customer: customer.id, status: 'all', limit: 1 });
    if (subscriptions.data.length) {
      if(planId==='starter'&&aiAddon&&subscriptions.data[0].metadata?.maiaBillingStudio===user.organization_id&&subscriptions.data[0].metadata?.maiaPlan==='starter')return NextResponse.json({reviewUrl:'/settings/billing/ai'},{headers});
      const portal = await stripe.billingPortal.sessions.create({ customer: customer.id, return_url: returnUrl, ...(config.portalConfigurationId?{configuration:config.portalConfigurationId}:{}) });
      return NextResponse.json({ url: portal.url }, { headers });
    }
    const local=(await lock.query('SELECT plan_id,started_at,expires_at FROM studio_trials WHERE organization_id=$1',[user.organization_id]))?.rows?.[0];
    if(local&&!local.started_at)return NextResponse.json({error:'Verify your email to start your trial.'},{status:409,headers});
    const pilot=(await lock.query('SELECT expires_at FROM studio_pilot_passes WHERE organization_id=$1 AND redeemed_at IS NOT NULL AND revoked_at IS NULL AND expires_at>now() ORDER BY expires_at DESC LIMIT 1',[user.organization_id]))?.rows?.[0];
    const accessEnd=pilot?.expires_at||local?.expires_at;
    const timing=accessEnd?localCheckoutTerms(new Date(accessEnd).toISOString()):requestedTrial(input.promoCode,config.promoEnabled,Math.floor(Date.now()/1000));
    const timingKey=local?String(Math.floor(new Date(accessEnd).getTime()/1000)):'legacy';
    const sessions = await stripe.checkout.sessions.list({ customer: customer.id, limit: 100 });
    if(sessions.has_more)throw Error('Billing checkout history needs review');
    const existing = sessions.data.find(session => session.mode === 'subscription' && session.metadata?.maiaBillingStudio === user.organization_id);
    if (existing?.status === 'complete') throw Error('Trial checkout is still syncing');
    async function checkoutResponse(session:Stripe.Checkout.Session){
      if(embedded){
        if(session.ui_mode!=='embedded'||session.metadata?.maiaBillingStudio!==user.organization_id||session.customer!==customer.id)throw Error('Embedded checkout scope mismatch');
        const full=session.client_secret?session:await stripe.checkout.sessions.retrieve(session.id);
        if(full.ui_mode!=='embedded'||full.metadata?.maiaBillingStudio!==user.organization_id||full.customer!==customer.id||full.status!=='open'||!full.client_secret)throw Error('Embedded checkout is unavailable');
        return NextResponse.json({clientSecret:full.client_secret,publishableKey:config.publishableKey},{headers});
      }
      if(!session.url)throw Error('Missing trial checkout URL');
      return NextResponse.json({url:session.url},{headers});
    }
    if (existing?.status === 'open') {
      const sameMode=embedded?existing.ui_mode==='embedded':existing.ui_mode!=='embedded';
      if((existing.metadata?.maiaAccessEndsAt||'legacy')===timingKey&&sameMode&&existing.metadata?.maiaPlanCatalog===BILLING_CATALOG_VERSION&&(existing.metadata?.maiaAiAddon==='true')===aiAddon&&(existing.metadata?.maiaOffer||'')===offer&&(existing.metadata?.maiaPlan||'starter')===planId)return checkoutResponse(existing);
      // Changing plan or presentation must leave only one payable session.
      try{const expired=await stripe.checkout.sessions.expire(existing.id);if(expired.status!=='expired')throw Error('Checkout changed');}
      catch{return NextResponse.json({error:'The previous checkout changed. Refresh billing before trying again.'},{status:409,headers});}
    }
    if(local)await lock.query('UPDATE studio_trials SET plan_id=$2,ai_addon=$3,checkout_started_at=coalesce(checkout_started_at,now()) WHERE organization_id=$1',[user.organization_id,planId,aiAddon]);

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customer.id,
      line_items: [{ price: priceId, quantity: 1 },...(aiAddon?[{price:config.aiAddonPriceId!,quantity:1}]:[])],
      metadata: { maiaBillingStudio: user.organization_id, maiaAccessEndsAt:timingKey,maiaOffer:offer,maiaPlan:planId,maiaPlanCatalog:BILLING_CATALOG_VERSION,maiaAiAddon:String(aiAddon) },
      payment_method_collection:'always',
      payment_method_types:['card'],
      subscription_data: { ...timing, ...(('trial_end' in timing||'trial_period_days' in timing)?{trial_settings:{end_behavior:{missing_payment_method:'cancel' as const}}}:{}), metadata: { maiaBillingStudio: user.organization_id,maiaOffer:offer,maiaPlan:planId,maiaPlanCatalog:BILLING_CATALOG_VERSION,maiaAiAddon:String(aiAddon) } },
      ...(embedded?{ui_mode:'embedded' as const,redirect_on_completion:'never' as const}:{success_url:returnUrl+'&checkout=complete',cancel_url:returnUrl}),
    }, { idempotencyKey: `${lockKey}:checkout:${existing?.id ?? 'first'}:${BILLING_CATALOG_VERSION}:${planId}:${aiAddon?'ai':'no-ai'}:${offer||'standard'}:${timingKey}${embedded?':embedded':''}` });
    return checkoutResponse(session);
  } finally {
    try {
      await lock.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [lockKey]);
      lock.release();
    } catch {
      lock.release(true);
    }
  }
}

