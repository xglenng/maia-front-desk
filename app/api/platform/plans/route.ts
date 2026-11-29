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
  const organizations=await pool.query('SELECT id FROM organizations WHERE id=ANY($1::uuid[])',[Array.from(new Set(ids.data))]);
  const stripe=process.env.STRIPE_SECRET_KEY?getStripe():null;
  const plans:Record<string,unknown>={};
  // Bound concurrent provider lookups; failures remain explicitly unavailable.
  for(let i=0;i<organizations.rows.length;i+=4)await Promise.all(organizations.rows.slice(i,i+4).map(async row=>{
   try{if(!stripe)throw Error('Billing not configured');plans[row.id]=await studioPlan(stripe,row.id);}catch{plans[row.id]={status:'unavailable'};}
  }));
  return reply({plans,checkedAt:new Date().toISOString()});
 }catch{return reply({error:'Plans could not be loaded.'},500);}
}
