export const BILLING_TRIAL_DAYS=30;
export const AI_ADDON_MONTHLY_CENTS=5000;
export const AI_ADDON_REPLIES=15000;
export const BILLING_CATALOG_VERSION='tiered-2026-12';
export const BILLING_PLANS = [
  {id:'starter',name:'Starter',monthlyCents:3000,smsSegments:500,aiReplies:0,consentForms:false,description:'The essentials for your studio.',features:['Hosted studio website and client request forms','Scheduling and calendar','Checkout and invoices','Invoice delivery by email or SMS','Manual SMS inbox']},
  {id:'professional',name:'Professional',monthlyCents:6900,smsSegments:1500,aiReplies:0,consentForms:true,description:'Booking essentials with digital consent.',features:['Everything in Starter','Digital consent forms','Client signatures and saved forms','Consent scheduling']},
  {id:'premium',name:'Premium',monthlyCents:12900,smsSegments:4000,aiReplies:15000,consentForms:true,description:'Your studio, assisted by Maia AI.',features:['Everything in Professional','AI replies and reviewable drafts','AI-assisted appointment conversations','Facebook and Instagram AI replies']},
] as const;
export type PlanId=typeof BILLING_PLANS[number]['id'];
export function isPlanId(value:unknown):value is PlanId{return BILLING_PLANS.some(plan=>plan.id===value);}
export function billingSelection(search:string){const query=new URLSearchParams(search);return {plan:isPlanId(query.get('plan'))?query.get('plan') as PlanId:'starter' as PlanId,promoCode:(query.get('offer')||'').slice(0,80),aiAddon:query.get('ai')==='1'};}
export function planFeatures(planId:PlanId,aiAddon=false){const plan=BILLING_PLANS.find(plan=>plan.id===planId)!;return {consentForms:plan.consentForms,aiReplies:plan.aiReplies>0||aiAddon};}

export function monthlyTotal(planId:PlanId,aiAddon=false){const plan=BILLING_PLANS.find(p=>p.id===planId)!;return plan.monthlyCents+(aiAddon&&plan.aiReplies===0?AI_ADDON_MONTHLY_CENTS:0);}
