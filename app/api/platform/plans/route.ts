import {localTrialStatus} from '@/packages/billing/trials.server';
import {BILLING_PLANS,monthlyTotal} from '@/packages/billing/plans';
import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {identity} from '@/packages/auth/server';
import {platformAdmin} from '@/packages/usage/metrics';
import {getStripe} from '@/packages/integrations/payments';
import {studioPlan} from '@/packages/billing/plan-summary.server';
import {pool} from '@/packages/db/src';
export async function GET(request:NextRequest){
 const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
 const user=await identity(request, true);if(!user)return reply({error:'Sign in required.'},401);
 if(!platformAdmin(user.id))return reply({error:'Platform administrator access required.'},403);
 const ids=z.array(z.string().uuid()).min(1).max(25).safeParse(request.nextUrl.searchParams.get('studios')?.split(','));
 if(!ids.success)return reply({error:'Choose up to 25 studios.'},400);
 try{
  const organizations=await pool.query(`SELECT o.id, (SELECT u.email FROM users u LEFT JOIN owner_welcome_emails w ON w.organization_id=o.id AND w.owner_id=u.id WHERE u.organization_id=o.id AND u.role='OWNER' ORDER BY (w.owner_id IS NOT NULL) DESC,u.created_at,u.id LIMIT 1) AS signup_email FROM organizations o WHERE o.id=ANY($1::uuid[])`,[Array.from(new Set(ids.data))]);
  const stripe=process.env.STRIPE_SECRET_KEY?getStripe():null;
  const plans:Record<string,unknown>={};
  // Bound concurrent provider lookups; failures remain explicitly unavailable.
  for(let i=0;i<organizations.rows.length;i+=4)await Promise.all(organizations.rows.slice(i,i+4).map(async row=>{
   try{const local=await localTrialStatus(row.id);if(local.grant){const g=local.grant;plans[row.id]={status:g.source==='pilot'?'pilot':'card_free_trial',name:BILLING_PLANS.find(p=>p.id===g.planId)!.name+(g.aiAddon?' + AI':''),trialEnd:Date.parse(g.endsAt)/1000,amountCents:monthlyTotal(g.planId,g.aiAddon),currency:'usd',interval:'month',intervalCount:1,cancelAtPeriodEnd:false,testMode:false};}else{if(!stripe)throw Error('Billing not configured');plans[row.id]=await studioPlan(stripe,row.id);}}catch{plans[row.id]={status:'unavailable'};}
  }));
  const signupEmails=Object.fromEntries(organizations.rows.map(row=>[row.id,row.signup_email||null]));
  return reply({plans,signupEmails,checkedAt:new Date().toISOString()});
 }catch{return reply({error:'Plans could not be loaded.'},500);}
}
