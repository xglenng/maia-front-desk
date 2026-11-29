'use client';
import {FormEvent,useEffect,useState} from 'react';
import {useSession} from '@/components/session-gate';
export default function Billing(){
 const user=useSession();
 const [config,setConfig]=useState<{enabled:boolean;testMode:boolean;promoEnabled:boolean}|null>(null);
 const [code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const abort=new AbortController();fetch('/api/billing',{cache:'no-store',signal:abort.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load billing.');setConfig(data);}).catch(reason=>{if(!abort.signal.aborted)setError(reason.message);});return()=>abort.abort();},[]);
 async function submit(event:FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');try{
  const response=await fetch('/api/billing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({promoCode:code})});const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to open billing.');
  const url=new URL(data.url);if(url.protocol!=='https:'||!['checkout.stripe.com','billing.stripe.com'].includes(url.hostname))throw Error('Invalid billing destination.');window.location.assign(url.href);
 }catch(reason){setError(reason instanceof Error?reason.message:'Unable to open billing.');setBusy(false);}}
 return <main style={{maxWidth:620,margin:'0 auto',padding:'40px 20px 100px'}}><a href="/settings">← Settings</a><h1>Maia subscription</h1>
 <p>Maia Studio is $69 USD per month after your free trial. Subscription billing is separate from processing client payments.</p>
 <p>New subscribers receive 30 days free. An eligible three-month offer replaces the standard trial; offers do not stack.</p>
 {config?.testMode&&<p role="status">Stripe test mode. No real subscription charges will be collected.</p>}
 {user?.role==='OWNER'&&config?.enabled&&<form onSubmit={submit}><label style={{display:'block'}}>Offer code (optional)<input value={code} maxLength={80} autoCapitalize="characters" autoComplete="off" onChange={event=>setCode(event.target.value)} style={{display:'block',width:'100%',boxSizing:'border-box',padding:12,margin:'8px 0 16px'}}/></label>
 <p>Enter your offer code before opening Stripe. Stripe displays the trial end date and recurring charge before you confirm. A payment method is required. Cancel before the trial ends to avoid the subscription charge.</p>
 <button disabled={busy} style={{padding:'12px 20px',minHeight:44}}>{busy?'Opening Stripe…':'Continue to Stripe / manage subscription'}</button></form>}
 {config&&!config.enabled&&<p>Subscription checkout is not available yet. Contact Maia support; your account has not been subscribed.</p>}
 {error&&<p role="alert">{error}</p>}<p><a href="/onboarding">Continue studio setup</a></p></main>;
}
