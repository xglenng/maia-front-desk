'use client';
import {FormEvent,useEffect,useState} from 'react';
import {useSession} from '@/components/session-gate';
import BillingPlanSelector from '@/components/billing-plan-selector';
import {BILLING_PLANS,billingSelection,monthlyTotal,type PlanId} from '@/packages/billing/plans';
import type {LocalTrial,LocalGrant} from '@/packages/billing/trial-policy';
import type {StudioAccess} from '@/packages/billing/access-policy';
type Config={enabled:boolean;testMode:boolean;plans:{id:PlanId;available:boolean}[];local:{trial:LocalTrial|null;grant:LocalGrant|null};access:StudioAccess};
export default function Billing(){
 const user=useSession();
 const [config,setConfig]=useState<Config|null>(null),[plan,setPlan]=useState<PlanId>('starter'),[aiAddon,setAiAddon]=useState(false);
 const [existingStarter,setExistingStarter]=useState<{state:string}|null>(null),[code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const c=new AbortController();fetch('/api/billing',{cache:'no-store',signal:c.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error||'Unable to load billing.');setConfig(data);const selected=billingSelection(window.location.search);setPlan(data.local?.grant?.planId||data.local?.trial?.planId||selected.plan);setAiAddon(data.local?.grant?.aiAddon??data.local?.trial?.aiAddon??selected.aiAddon);}).catch(e=>{if(!c.signal.aborted)setError(e.message);});
 fetch('/api/billing/ai',{cache:'no-store',signal:c.signal}).then(async r=>{if(r.ok)setExistingStarter(await r.json());}).catch(()=>{});return()=>c.abort();},[]);
 async function beginCheckout(p:PlanId){if(!config?.enabled){setError('Subscription checkout is not available yet. Contact Maia support.');return;}window.location.assign('/settings/billing/card?'+new URLSearchParams({plan:p,...(p===plan&&aiAddon&&p!=='premium'?{ai:'1'}:{})}));}
 async function redeem(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');try{const r=await fetch('/api/billing/pilot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});const b=await r.json();if(!r.ok)throw Error(b.error||'Unable to redeem this pass.');window.location.assign('/');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const grant=config?.local?.grant,trial=config?.local?.trial;
 const current=grant&&BILLING_PLANS.find(p=>p.id===grant.planId);
 return <main style={{maxWidth:1040,margin:'0 auto',padding:'40px 20px 100px'}}><a href="/settings">← Settings</a><h1>Your Maia subscription</h1>
 {grant&&<section role="status"><h2>{grant.source==='pilot'?'Invited pilot access':'Your 30-day free trial is active'}</h2><p>{current?.name}{grant.aiAddon?' + AI':''} · Access ends {new Date(grant.endsAt).toLocaleString()}.</p><p>No card is required during your trial. Add a card if you want your selected subscription to begin after your free access ends.</p><a href="/">Continue using Maia</a></section>}
 {trial&&!grant&&config?.access.state!=='ready'&&<section role="status"><h2>Your trial has ended</h2><p>Your records are preserved. Subscribe to resume AI, messaging, and bookings, or redeem a pilot pass if Maia has invited your studio.</p><a href="/">View your saved records</a></section>}
 {!trial&&<p>Existing subscriptions and trials keep their current terms.</p>}
 {config?.testMode&&<p role="status">Stripe test mode. No real subscription charges will be collected.</p>}
 {existingStarter&&<section><h2>Your Starter subscription</h2>{existingStarter.state==='included'?<p>AI is included. Consent forms remain excluded.</p>:<a href="/settings/billing/ai">Add AI to Starter — $50/month</a>}</section>}
 <BillingPlanSelector value={plan} onChange={p=>{setPlan(p);if(p==='premium')setAiAddon(false);}} aiAddon={aiAddon} onAiAddonChange={setAiAddon} trialAvailable={false} disabled={busy} onContinue={p=>void beginCheckout(p)}/>
 <section aria-labelledby="billing-communications"><h2 id="billing-communications">Invoices and consent forms</h2><p>All plans include invoices with email or SMS delivery. Payment collection requires a connected payment account. SMS delivery requires an approved messaging setup and client permission, and uses your plan’s SMS allowance.</p><p>Digital consent forms, signatures, and saved forms are included with Professional and Premium, with consent-link delivery by SMS or a shareable form link. Starter, including Starter with the AI add-on, does not include consent forms. Client request forms are included with every studio website.</p></section>
 {user?.role==='OWNER'&&<p>{BILLING_PLANS.find(p=>p.id===plan)?.name}{aiAddon&&plan!=='premium'?' + AI':''}: ${monthlyTotal(plan,aiAddon)/100}/month USD if you subscribe. Stripe shows the exact first billing date before confirmation. Existing paid subscriptions are managed through Stripe.</p>}
 {trial&&user?.role==='OWNER'&&<details><summary>Have an invited pilot pass?</summary><p>Pilot passes are issued by Maia for a specific studio and expire on the date provided. They do not cancel any existing paid subscription.</p><form onSubmit={redeem}><label>Pilot pass<input autoComplete="off" value={code} onChange={e=>setCode(e.target.value)} required maxLength={100}/></label><button disabled={busy}>{busy?'Checking…':'Redeem pilot pass'}</button></form></details>}
 {error&&<p role="alert">{error}</p>}</main>;
}
