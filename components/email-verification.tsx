'use client';
import {useEffect,useRef,useState} from 'react';
import {setupAccountMatches,setupAccountPath,verificationLinkState} from '@/packages/auth/setup-account';
import {billingSelection} from '@/packages/billing/plans';
import {BRAND_ASSET_ROOT} from '@/app/brand-assets';
import './email-verification.css';
function verifiedDestination(result:{next?:string;organizationId?:string;role?:string}){
 const next=result.next||'/';
 if(next!=='/'||result.role!=='OWNER'||!result.organizationId)return next;
 try{
  const key=`maia:texting-setup:${result.organizationId}`;
  if(localStorage.getItem(key)==='managed'){
   localStorage.removeItem(key);
   return '/settings/sms?tab=business&setup=managed';
  }
 }catch{}
 return next;
}
export default function EmailVerification(){
 const [mismatch,setMismatch]=useState(false),[signInNext,setSignInNext]=useState(''),[email,setEmail]=useState('');
 const [token,setToken]=useState(''),[verified,setVerified]=useState(false),[signedIn,setSignedIn]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[billing,setBilling]=useState('/settings/billing/card'),[continueTo,setContinueTo]=useState('/');
 const tokenRef=useRef<string|undefined>(undefined);
 const [missingLinkToken,setMissingLinkToken]=useState(false);
 useEffect(()=>{
  const url=new URL(window.location.href);
  const ownerHint=url.searchParams.get('owner');
  if(tokenRef.current===undefined){
   tokenRef.current=new URLSearchParams(url.hash.slice(1)).get('token')||'';
   setToken(tokenRef.current);
   window.history.replaceState(window.history.state,'',url.pathname+url.search);
  }
  const linkState=verificationLinkState(ownerHint,tokenRef.current);
  if(ownerHint){
   try{setSignInNext(setupAccountPath(ownerHint,url.search));}
   catch{setMismatch(true);return;}
  }
  const selection=billingSelection(url.search);
  setBilling('/settings/billing/card?'+new URLSearchParams({plan:selection.plan,...(selection.aiAddon?{ai:'1'}:{})}));
  let active=true;
  async function checkStatus(){
   try{
    const response=await fetch('/api/auth/email-verification',{cache:'no-store'});
    if(!active)return;
    if(response.status===401){
     setSignedIn(false);
     setMissingLinkToken(linkState==='incomplete-email-link');
     return;
    }
    const status=await response.json();
    if(!active)return;
    if(!response.ok)throw Error(status.error);
    setEmail(status.email||'');
    if(ownerHint&&!setupAccountMatches(ownerHint,{id:status.accountId,role:status.role})){
     setMismatch(true);
     return;
    }
    setContinueTo(status.next||'/');
    if(status.verified){
     setVerified(true);
     window.location.replace(verifiedDestination(status));
    }else if(linkState==='confirmation'&&ownerHint&&status.role==='OWNER'){
     await submit('complete',undefined,tokenRef.current);
    }else if(linkState==='incomplete-email-link'){
     setMissingLinkToken(true);
    }else if(linkState==='signup'&&status.required&&status.role==='OWNER'){
     void submit('ensure',selection);
    }
   }catch{if(active)setError('Unable to check verification status. Please try again.');}
  }
  void checkStatus();
  return()=>{active=false;};
 },[]);
 async function submit(action:'complete'|'resend'|'ensure',selectionOverride?:{plan:string;aiAddon:boolean},verificationToken=token){
  setBusy(true);setError('');setMessage('');
  const selected=selectionOverride||billingSelection(billing.split('?')[1]||'');
  try{const r=await fetch('/api/auth/email-verification',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...(action==='complete'?{token:verificationToken}:{plan:selected.plan,aiAddon:selected.aiAddon})})});const b=await r.json();if(b.code==='ACCOUNT_MISMATCH')setMismatch(true);if(!r.ok)throw Error(b.error||'Unable to verify email.');setMessage(b.message);if(b.email)setEmail(b.email);if(action==='resend'&&b.sent){setToken('');setMissingLinkToken(false);const query=new URLSearchParams(window.location.search);query.delete('owner');window.history.replaceState(null,'',window.location.pathname+(query.size?'?'+query:''));}if(b.verified){setContinueTo(b.next||'/');setVerified(true);setToken('');if(signedIn)window.location.replace(verifiedDestination(b));}}
  catch(e){setError(e instanceof Error?e.message:'Unable to connect. Please try again.');}finally{setBusy(false);}
 }
 async function switchAccount(){setError('');try{const r=await fetch('/api/auth/session',{method:'DELETE'});if(!r.ok)throw Error();window.history.replaceState(null,'',window.location.pathname+window.location.search+(token?'#token='+encodeURIComponent(token):''));window.location.reload();}catch{setError('Unable to sign out. Please try again.');}}
 return <main className="verification-shell"><section className="verification-card">
  <a className="verification-brand" href="/" aria-label="Maia home"><img src={BRAND_ASSET_ROOT+'/icon-180.png'} width="56" height="56" alt=""/><span>Maia<small>Your front desk, with a little help.</small></span></a>
  <p className="verification-eyebrow">YOUR STUDIO STARTS HERE</p><h1>{verified?'Email verified':'Verify your email'}</h1>
  <p>{verified?'Your studio can now start its trial and activate messaging.':'Check your inbox for a Maia verification link. Verify your studio owner email before starting your trial or activating messaging. Links expire after 30 minutes.'}</p>
  {signedIn&&email&&<p>Signed in as <strong>{email}</strong>.</p>}
  {mismatch&&<><p role="alert">This email link belongs to a different Maia account. Sign out to continue with the account that received it.</p><button onClick={switchAccount} className="verification-primary">Sign out and continue</button><p><a href={'/verify-email?'+new URLSearchParams({plan:billingSelection(billing.split('?')[1]||'').plan,...(billingSelection(billing.split('?')[1]||'').aiAddon?{ai:'1'}:{})})}>Verify the signed-in account instead</a></p></>}
  {!mismatch&&!verified&&token&&<button disabled={busy} onClick={()=>submit('complete')} className="verification-primary">Verify email</button>}
  {!mismatch&&!verified&&signedIn&&<button disabled={busy} onClick={()=>submit('resend')} className="verification-primary">Resend verification email</button>}
  {!mismatch&&verified&&<a href={signedIn?continueTo:'/login?next='+encodeURIComponent(signInNext||continueTo)} className="verification-primary">{signedIn?'Continue to Maia':'Sign in to continue'}</a>}
  {!signedIn&&!verified&&<p><a href="/login">Sign in</a> to request a new verification email.</p>}
  {missingLinkToken&&!mismatch&&!verified&&<p className="verification-error" role="alert">The verification link opened without its code. Copy the full link from your latest Maia email into this browser. If it still opens here, request a new email and use the newest link.</p>}
  {message&&<p className="verification-notice" role="status">{message}</p>}{error&&<p className="verification-error" role="alert">{error}</p>}
  {!verified&&<div className="verification-trial"><strong>30 days free. No card required.</strong><p>Your trial starts after verification and keeps the plan you selected.</p></div>}
  <p className="verification-help">For the smoothest setup, open your email link in the browser where you signed up. Using another browser? Verify there, then sign in with the same email address.</p>
 </section><p className="verification-footer">Maia Front Desk · Gavakata Software LLC</p></main>;
}
