'use client';
import {FormEvent,useEffect,useState} from 'react';
import {useSession} from '@/components/session-gate';
import BillingPlanSelector from '@/components/billing-plan-selector';
import {BILLING_PLANS,billingSelection,type PlanId} from '@/packages/billing/plans';
export default function Billing(){
 const user=useSession();
 const [config,setConfig]=useState<{enabled:boolean;testMode:boolean;promoEnabled:boolean;plans:{id:PlanId;available:boolean}[]}|null>(null);
 const [plan,setPlan]=useState<PlanId>('starter');
 const [code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const selection=billingSelection(window.location.search);setPlan(selection.plan);setCode(selection.promoCode);const abort=new AbortController();fetch('/api/billing',{cache:'no-store',signal:abort.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load billing.');setConfig(data);}).catch(reason=>{if(!abort.signal.aborted)setError(reason.message);});return()=>abort.abort();},[]);
 async function submit(event:FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');try{
  const response=await fetch('/api/billing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plan,promoCode:code})});const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to open billing.');
  const url=new URL(data.url);if(url.protocol!=='https:'||!['checkout.stripe.com','billing.stripe.com'].includes(url.hostname))throw Error('Invalid billing destination.');window.location.assign(url.href);
 }catch(reason){setError(reason instanceof Error?reason.message:'Unable to open billing.');setBusy(false);}}
 const selected=BILLING_PLANS.find(item=>item.id===plan)!;
 const available=config?.plans?.some(item=>item.id===plan&&item.available);
 return <main style={{maxWidth:1040,margin:'0 auto',padding:'40px 20px 100px'}}><a href="/settings">← Settings</a><h1>Choose your Maia subscription</h1>
 <p>Pick the plan that fits your studio. New subscribers receive 30 days free. An eligible three-month offer replaces the standard trial; offers do not stack.</p>
 {config?.testMode&&<p role="status">Stripe test mode. No real subscription charges will be collected.</p>}
 <form onSubmit={submit}><BillingPlanSelector value={plan} onChange={setPlan} disabled={busy}/>
 {user?.role==='OWNER'&&config?.enabled&&<><label style={{display:'block'}}>Offer code (optional)<input value={code} maxLength={80} autoCapitalize="characters" autoComplete="off" onChange={event=>setCode(event.target.value)} style={{display:'block',width:'100%',maxWidth:420,boxSizing:'border-box',padding:12,margin:'8px 0 16px'}}/></label>
 <p><strong>{selected.name}: ${selected.monthlyCents/100} USD/month after your trial.</strong> Enter your offer code before opening Stripe. Stripe shows the exact trial end date and recurring charge before you confirm. A payment method is required; cancel before the trial ends to avoid subscription charges.</p>
 <p>Client payment processing fees are separate from your Maia subscription.</p>
 {!available&&<p role="status">This plan is temporarily unavailable. Contact Maia support.</p>}
 <button disabled={busy||!available} style={{padding:'12px 20px',minHeight:44}}>{busy?'Opening Stripe…':'Continue to Stripe / manage subscription'}</button></>}
 </form>{config&&!config.enabled&&<p>Subscription checkout is not available yet. Contact Maia support; your account has not been subscribed.</p>}
 {error&&<p role="alert">{error}</p>}<p><a href="/onboarding">Continue studio setup</a></p></main>;
}
