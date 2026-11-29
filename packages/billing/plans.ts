export const BILLING_PLANS = [
  {id:'starter',name:'Starter',monthlyCents:6900,smsSegments:500,aiReplies:2000,description:'For solo artists and small studios.'},
  {id:'professional',name:'Professional',monthlyCents:12900,smsSegments:1500,aiReplies:5000,description:'For studios with a busier inbox.'},
  {id:'premium',name:'Premium',monthlyCents:24900,smsSegments:4000,aiReplies:15000,description:'For teams handling more conversations.'},
] as const;
export type PlanId=typeof BILLING_PLANS[number]['id'];
export function isPlanId(value:unknown):value is PlanId{return BILLING_PLANS.some(plan=>plan.id===value);}
export function billingSelection(search:string){const query=new URLSearchParams(search);return {plan:isPlanId(query.get('plan'))?query.get('plan') as PlanId:'starter' as PlanId,promoCode:(query.get('offer')||'').slice(0,80)};}
