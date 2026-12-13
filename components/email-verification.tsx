'use client';
import {useEffect,useState} from 'react';
import {billingSelection} from '@/packages/billing/plans';
export default function EmailVerification(){
 const [token,setToken]=useState(''),[verified,setVerified]=useState(false),[signedIn,setSignedIn]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[billing,setBilling]=useState('/settings/billing/card');
 useEffect(()=>{
  const raw=new URLSearchParams(window.location.hash.slice(1)).get('token')||'';setToken(raw);window.history.replaceState(null,'',window.location.pathname+window.location.search);
  const selection=billingSelection(window.location.search);setBilling('/settings/billing/card?'+new URLSearchParams({plan:selection.plan,...(selection.aiAddon?{ai:'1'}:{})}));
  fetch('/api/auth/email-verification').then(async r=>{if(r.status===401){setSignedIn(false);return;}const b=await r.json();if(!r.ok)throw Error(b.error);setVerified(b.verified&&!raw);if(b.verified&&!raw)window.location.replace('/settings/billing/card?'+new URLSearchParams({plan:selection.plan,...(selection.aiAddon?{ai:'1'}:{})}));}).catch(()=>setError('Unable to check verification status. Please try again.'));
 },[]);
 async function submit(action:'complete'|'resend'){
  setBusy(true);setError('');setMessage('');
  try{const r=await fetch('/api/auth/email-verification',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...(action==='complete'?{token}:{plan:billingSelection(billing.split('?')[1]||'').plan,aiAddon:billingSelection(billing.split('?')[1]||'').aiAddon})})});const b=await r.json();if(!r.ok)throw Error(b.error||'Unable to verify email.');setMessage(b.message);if(b.verified){setVerified(true);setToken('');if(signedIn)window.location.replace(billing);}}
  catch(e){setError(e instanceof Error?e.message:'Unable to connect. Please try again.');}finally{setBusy(false);}
 }
 return <main style={{maxWidth:480,margin:'50px auto',padding:24,lineHeight:1.6}}>
  <p>Maia</p><h1>{verified?'Email verified':'Verify your email'}</h1>
  <p>{verified?'Your studio can now start its trial and activate messaging.':'Check your inbox for a Maia verification link. Verify your studio owner email before starting your trial or activating messaging. Links expire after 30 minutes.'}</p>
  {!verified&&token&&<button disabled={busy} onClick={()=>submit('complete')} style={button}>Verify email</button>}
  {!verified&&signedIn&&<button disabled={busy} onClick={()=>submit('resend')} style={button}>Resend verification email</button>}
  {verified&&<a href={signedIn?billing:'/login?next='+encodeURIComponent(billing)} style={{display:'inline-block',...button}}>{signedIn?'Continue to card setup':'Sign in to continue'}</a>}
  {!signedIn&&!verified&&<p><a href="/login">Sign in</a> to request a new verification email.</p>}
  <p role="status">{message}</p><p role="alert">{error}</p>
  {!verified&&<p>Maia unlocks after email verification and trial checkout.</p>}
 </main>;
}
const button={padding:'12px 18px',borderRadius:24,border:'1px solid #666',margin:'6px 8px 6px 0',background:'#181716',color:'#fff',fontSize:16,cursor:'pointer'};
