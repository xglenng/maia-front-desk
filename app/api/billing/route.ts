import {localTrialStatus} from '@/packages/billing/trials.server';
import {studioAccess} from '@/packages/billing/access.server';
import { NextRequest, NextResponse } from 'next/server';
import { identity, protectedRoute } from '@/packages/auth/server';
import {openSubscriptionCheckout} from '@/packages/billing/checkout.server';
import { z } from 'zod';
import { availablePlans, billingConfiguration, requestedTrial } from '@/packages/billing/policy';
import { getStripe } from '@/packages/integrations/payments';

const headers = { 'Cache-Control': 'private, no-store' };

async function startTrial(request: NextRequest) {
  const user = (await identity(request))!;
  const config=billingConfiguration();
  const input=z.object({plan:z.enum(['starter','professional','premium']).optional(),aiAddon:z.boolean().optional(),embedded:z.boolean().optional(),promoCode:z.string().trim().max(80).optional()}).safeParse(await request.json());
  if(!input.success)return NextResponse.json({error:'Invalid billing request.'},{status:400,headers});
  if(!config.enabled)return NextResponse.json({error:'Subscription checkout is not configured yet.'},{status:503,headers});
  // Validate before creating any provider resources.
  try { requestedTrial(input.data.promoCode,config.promoEnabled,Math.floor(Date.now()/1000)); }
  catch(error){return NextResponse.json({error:(error as Error).message},{status:400,headers});}

  return openSubscriptionCheckout(user,input.data,getStripe(),config);
}

export const GET = protectedRoute(async (request:NextRequest) => {
  const user=(await identity(request))!;
  const local=await localTrialStatus(user.organization_id);
  const access=await studioAccess(user.organization_id);
  const config=billingConfiguration();
  const {enabled,testMode,promoEnabled}=config;
  return NextResponse.json({enabled,testMode,promoEnabled,local,access,plans:availablePlans(config),embeddedAvailable:config.embeddedAvailable,aiAddonAvailable:Boolean(config.aiAddonPriceId),currency:'USD'}, {headers});
}, true);

export const POST = protectedRoute(startTrial, true);
