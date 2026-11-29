import { NextRequest, NextResponse } from 'next/server';
import { identity, protectedRoute } from '@/packages/auth/server';
import {openSubscriptionCheckout} from '@/packages/billing/checkout.server';
import { z } from 'zod';
import { billingConfiguration, requestedTrial } from '@/packages/billing/policy';
import { getStripe } from '@/packages/integrations/payments';

const headers = { 'Cache-Control': 'private, no-store' };

async function startTrial(request: NextRequest) {
  const user = (await identity(request))!;
  const config=billingConfiguration();
  const {priceId}=config;
  const input=z.object({promoCode:z.string().trim().max(80).optional()}).safeParse(await request.json());
  if(!input.success)return NextResponse.json({error:'Invalid billing request.'},{status:400,headers});
  if(!config.enabled||!priceId)return NextResponse.json({error:'Subscription checkout is not configured yet.'},{status:503,headers});
  // Validate before creating any provider resources.
  try { requestedTrial(input.data.promoCode,config.promoEnabled,Math.floor(Date.now()/1000)); }
  catch(error){return NextResponse.json({error:(error as Error).message},{status:400,headers});}

  return openSubscriptionCheckout(user,input.data,getStripe(),config);
}

export const GET = protectedRoute(async () => {
  const {enabled,testMode,promoEnabled}=billingConfiguration();
  return NextResponse.json({enabled,testMode,promoEnabled,monthlyCents:6900,currency:'USD'}, {headers});
}, true);

export const POST = protectedRoute(startTrial, true);
