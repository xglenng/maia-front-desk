'use client';
import {FormEvent,useEffect,useState} from 'react';
import {useSession} from '@/components/session-gate';
import BillingPlanSelector from '@/components/billing-plan-selector';
import {BILLING_PLANS,billingSelection,monthlyTotal,type PlanId} from '@/packages/billing/plans';
export default function Billing(){
 const user=useSession();
 const [config,setConfig]=useState<{enabled:boolean;testMode:boolean;promoEnabled:boolean;plans:{id:PlanId;available:boolean}[]}|null>(null);
 const [plan,setPlan]=useState<PlanId>('starter');
 const [aiAddon,setAiAddon]=useState(false);
 const [verificationUrl,setVerificationUrl]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const selection=billingSelection(window.location.search);setPlan(selection.plan);setAiAddon(selection.aiAddon);const abort=new AbortController();fetch('/api/billing',{cache:'no-store',signal:abort.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load billing.');setConfig(data);}).catch(reason=>{if(!abort.signal.aborted)setError(reason.message);});return()=>abort.abort();},[]);
 async function submit(event:FormEvent){event.preventDefault();await beginCheckout(plan);}
 async function beginCheckout(selectedPlan:PlanId){if(!config?.enabled){setError('Subscription checkout is not available yet.');return;}if(busy)return;setBusy(true);setError('');try{
  const response=await fetch('/api/billing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plan:selectedPlan,aiAddon:selectedPlan===plan&&aiAddon&&selectedPlan!=='premium'})});const data=await response.json();if(!response.ok){if(data.verificationUrl)setVerificationUrl(data.verificationUrl);throw Error(data.error||'Unable to open billing.');}
  const url=new URL(data.url);if(url.protocol!=='https:'||!['checkout.stripe.com','billing.stripe.com'].includes(url.hostname))throw Error('Invalid billing destination.');window.location.assign(url.href);
 }catch(reason){setError(reason instanceof Error?reason.message:'Unable to open billing.');setBusy(false);}}
 useEffect(()=>{
  if(new URLSearchParams(window.location.search).get('checkout')!=='complete')return;
  let active=true;const refresh=async()=>{try{const r=await fetch('/api/auth/session',{cache:'no-store'});if(!r.ok)return;const data=await r.json();if(active&&data.access?.state==='ready')window.location.replace('/');}catch{}};
  void refresh();const timer=window.setInterval(()=>void refresh(),4000);return()=>{active=false;window.clearInterval(timer);};
 },[]);
 const selected=BILLING_PLANS.find(item=>item.id===plan)!;
 const available=config?.plans?.some(item=>item.id===plan&&item.available);
 return <main style={{maxWidth:1040,margin:'0 auto',padding:'40px 20px 100px'}}><a href="/settings">← Settings</a><h1>Choose your Maia subscription</h1>
 <p>Pick the plan that fits your studio. New subscribers receive 30 days free. Existing subscriptions and trials keep their current terms.</p>
 {config?.testMode&&<p role="status">Stripe test mode. No real subscription charges will be collected.</p>}
 <form onSubmit={submit}><BillingPlanSelector value={plan} onChange={selected=>{setPlan(selected);if(selected==='premium')setAiAddon(false);}} aiAddon={aiAddon} onAiAddonChange={setAiAddon} disabled={busy} onContinue={selected=>void beginCheckout(selected)}/>
 {user?.role==='OWNER'&&config?.enabled&&<>
 <p><strong>{selected.name}: ${monthlyTotal(plan,aiAddon)/100} USD/month after your trial.</strong> Stripe shows the exact trial end date and recurring charge before you confirm. A payment method is required; cancel before the trial ends to avoid subscription charges.</p>
 <p>Client payment processing fees are separate from your Maia subscription.</p>
 {!available&&<p role="status">This plan is temporarily unavailable. Contact Maia support.</p>}
 <button disabled={busy||!available} style={{padding:'12px 20px',minHeight:44}}>{busy?'Opening Stripe…':'Continue to Stripe / manage subscription'}</button></>}
 </form>{config&&!config.enabled&&<p>Subscription checkout is not available yet. Contact Maia support; your account has not been subscribed.</p>}
 {error&&<p role="alert">{error}</p>}{verificationUrl&&<p><a href={verificationUrl}>Verify your email to continue</a></p>}</main>;
}
