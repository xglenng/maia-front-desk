'use client';
import {FormEvent,useEffect,useState} from 'react';
import {useSession} from '@/components/session-gate';
import BillingPlanSelector from '@/components/billing-plan-selector';
import {BILLING_PLANS,billingSelection,monthlyTotal,type PlanId} from '@/packages/billing/plans';
export default function Billing(){
 const user=useSession();
 const [config,setConfig]=useState<{enabled:boolean;testMode:boolean;promoEnabled:boolean;plans:{id:PlanId;available:boolean}[]}|null>(null);
 const [existingStarter,setExistingStarter]=useState<{state:string}|null>(null);
 useEffect(()=>{const c=new AbortController();fetch('/api/billing/ai',{cache:'no-store',signal:c.signal}).then(async r=>{if(r.ok)setExistingStarter(await r.json());}).catch(()=>{});return()=>c.abort();},[]);
 const [plan,setPlan]=useState<PlanId>('starter');
 const [aiAddon,setAiAddon]=useState(false);
 const [verificationUrl,setVerificationUrl]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const selection=billingSelection(window.location.search);setPlan(selection.plan);setAiAddon(selection.aiAddon);const abort=new AbortController();fetch('/api/billing',{cache:'no-store',signal:abort.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load billing.');setConfig(data);}).catch(reason=>{if(!abort.signal.aborted)setError(reason.message);});return()=>abort.abort();},[]);
 async function submit(event:FormEvent){event.preventDefault();await beginCheckout(plan);}
 async function beginCheckout(selectedPlan:PlanId){
  if(!config?.enabled){setError('Subscription checkout is not available yet.');return;}
  window.location.assign('/settings/billing/card?'+new URLSearchParams({plan:selectedPlan,...(selectedPlan===plan&&aiAddon&&selectedPlan!=='premium'?{ai:'1'}:{})}));
 }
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
 {existingStarter&&<section style={{padding:20,border:'1px solid #ccc',borderRadius:12,marginBottom:24}}><h2>Your Starter subscription</h2>{existingStarter.state==='included'?<p>AI is already included. Consent forms remain excluded.</p>:<p><a href="/settings/billing/ai">Add AI to Starter — $50/month</a></p>}</section>}
 <form onSubmit={submit}><BillingPlanSelector value={plan} onChange={selected=>{setPlan(selected);if(selected==='premium')setAiAddon(false);}} aiAddon={aiAddon} onAiAddonChange={setAiAddon} disabled={busy} onContinue={selected=>void beginCheckout(selected)}/>
 {user?.role==='OWNER'&&config?.enabled&&<>
 <p><strong>{selected.name}: ${monthlyTotal(plan,aiAddon)/100} USD/month after your trial.</strong> Stripe shows the exact trial end date and recurring charge before you confirm. A payment method is required; cancel before the trial ends to avoid subscription charges.</p>
 <p>Client payment processing fees are separate from your Maia subscription.</p>
 {!available&&<p role="status">This plan is temporarily unavailable. Contact Maia support.</p>}
 <button disabled={busy||!available} style={{padding:'12px 20px',minHeight:44}}>{busy?'Opening Stripe…':'Continue to card setup / manage subscription'}</button></>}
 </form>{config&&!config.enabled&&<p>Subscription checkout is not available yet. Contact Maia support; your account has not been subscribed.</p>}
 {error&&<p role="alert">{error}</p>}{verificationUrl&&<p><a href={verificationUrl}>Verify your email to continue</a></p>}</main>;
}
