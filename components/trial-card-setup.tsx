'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {loadStripe} from '@stripe/stripe-js/pure';
import type {LocalGrant,LocalTrial} from '@/packages/billing/trial-policy';
import {billingSelection,BILLING_PLANS,monthlyTotal,type PlanId} from '@/packages/billing/plans';
export default function TrialCardSetup(){
 const [local,setLocal]=useState<{trial:LocalTrial|null;grant:LocalGrant|null}|null>(null);
 const container=useRef<HTMLDivElement>(null);
 const [selection,setSelection]=useState<{plan:PlanId;aiAddon:boolean}|null>(null),[status,setStatus]=useState('Loading secure card setup…'),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{const chosen=billingSelection(window.location.search);setSelection({plan:chosen.plan,aiAddon:chosen.plan!=='premium'&&chosen.aiAddon});},[]);
 useEffect(()=>{
  if(!selection)return;
  let disposed=false,destroy:(()=>void)|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  const abort=new AbortController();let checks=0;
  async function confirmAccess(){
   if(disposed)return;
   setStatus('Your card setup is complete. Confirming your subscription…');
   try{const r=await fetch('/api/auth/session',{cache:'no-store',signal:abort.signal});const data=await r.json();if(disposed)return;if(r.ok&&data.access?.state==='ready'){window.location.replace('/');return;}}
   catch{if(disposed)return;}
   if(++checks>=45){setError('Stripe confirmation is taking longer than expected. Retry to check your existing setup; you will not create a second subscription.');return;}
   timer=setTimeout(()=>void confirmAccess(),4000);
  }
  async function mount(){
   setError('');setStatus('Loading secure card setup…');
   const current=await fetch('/api/auth/session',{cache:'no-store',signal:abort.signal});
   if(current.ok){const session=await current.json();if(disposed)return;}
   const billing=await fetch('/api/billing',{cache:'no-store',signal:abort.signal});if(billing.ok){const details=await billing.json();if(!disposed)setLocal(details.local||null);}
   const response=await fetch('/api/billing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...selection,embedded:true}),cache:'no-store',signal:abort.signal});
   const data=await response.json();if(disposed)return;
   if(!response.ok)throw Error(data.error||'Unable to open secure card setup.');
   if(data.reviewUrl==='/settings/billing/ai'){window.location.assign(data.reviewUrl);return;}
   if(data.url){const url=new URL(data.url);if(url.protocol!=='https:'||url.hostname!=='billing.stripe.com')throw Error('Invalid subscription management link.');window.location.assign(url.href);return;}
   if(typeof data.clientSecret!=='string'||!/^pk_(live|test)_[A-Za-z0-9]+$/.test(data.publishableKey||''))throw Error('Secure card setup is unavailable.');
   const stripe=await loadStripe(data.publishableKey);if(disposed)return;if(!stripe)throw Error('Unable to load Stripe. Check your connection and retry.');
   const checkout=await stripe.createEmbeddedCheckoutPage({clientSecret:data.clientSecret,onComplete:()=>{if(!disposed)void confirmAccess();}});
   if(disposed){checkout.destroy();return;}
   destroy=()=>checkout.destroy();if(container.current)checkout.mount(container.current);setStatus('Card details are securely handled by Stripe.');
  }
  void mount().catch(e=>{if(!disposed){setStatus('');setError(e instanceof Error?e.message:'Unable to open card setup.');}});
  return()=>{disposed=true;abort.abort();if(timer)clearTimeout(timer);destroy?.();};
 },[selection,attempt]);
 const plan=BILLING_PLANS.find(p=>p.id===selection?.plan);
 const query=selection?new URLSearchParams({plan:selection.plan,...(selection.aiAddon?{ai:'1'}:{})}).toString():'';
 return <section style={{maxWidth:1040,margin:'24px auto',padding:'16px 0 60px'}}>
  <h1>Add your subscription card</h1>
  {local?.grant&&<p role="status">Your free access is active. <Link href="/">Continue using Maia without adding a card</Link>.</p>}
  {plan&&selection&&<p><strong>{plan.name}{selection.aiAddon?' + AI':''} · ${monthlyTotal(selection.plan,selection.aiAddon)/100}/month USD.</strong> {local?.grant?`Your free access ends ${new Date(local.grant.endsAt).toLocaleString()}. Subscription billing begins no earlier than that date.`:local?.trial?'Your trial has ended. Stripe shows your first subscription charge before you confirm.':'Stripe shows your trial and billing dates before you confirm.'}</p>}
  <p>Card details are securely handled by Stripe. Adding a card authorizes the recurring subscription shown below; it does not restart your trial.</p>
  <p><Link href={'/settings/billing?'+query} className="trial-plan-link">← Change plan</Link></p>
  <p role="status">{status}</p>
  {error&&<div role="alert"><p>{error}</p><button onClick={()=>setAttempt(v=>v+1)} style={{padding:'12px 18px'}}>Retry card setup</button></div>}
  <div ref={container} aria-label="Secure Stripe trial checkout" style={{background:'#fff',borderRadius:12,overflow:'hidden'}}/>
  <p><Link href={'/settings/billing?'+query} className="trial-plan-link">Cancel and return to plans</Link></p>
 </section>;
}
