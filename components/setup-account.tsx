'use client';
import {useEffect,useState} from 'react';
import {guidedSetupWelcomePath} from '@/packages/onboarding/welcome';
import {setupAccountMatches,setupAccountPath} from '@/packages/auth/setup-account';
export default function SetupAccount(){
 const [state,setState]=useState('loading'),[error,setError]=useState(''),[next,setNext]=useState(''),[signedInEmail,setSignedInEmail]=useState('');
 useEffect(()=>{let active=true;
  async function check(){try{
   const owner=new URLSearchParams(window.location.search).get('owner')||'';
   const query=new URLSearchParams(window.location.search);
   const path=setupAccountPath(owner,query.has('plan')?query.toString():undefined);setNext(path);
   const response=await fetch('/api/auth/session',{cache:'no-store'});
   if(!active)return;
   if(response.status===401){setState('signed_out');return;}
   const data=await response.json();if(!response.ok)throw Error();
   if(!setupAccountMatches(owner,data.user)){setSignedInEmail(data.user.email||'');setState('mismatch');return;}
   // Normal session gating still enforces verification and card setup at the destination.
   if(data.access?.state==='ready'){window.location.replace(guidedSetupWelcomePath);return;}
   const destination=data.access?.next||'/verify-email';
   const selection=new URLSearchParams(path.split('?')[1]);selection.delete('owner');
   window.location.replace(destination+(selection.size?'?'+selection:''));
  }catch{if(active){setState('error');setError('Unable to open this setup link. Check the link and try again.');}}}
  void check();return()=>{active=false;};
 },[]);
 async function switchAccount(){try{const r=await fetch('/api/auth/session',{method:'DELETE'});if(!r.ok)throw Error();window.location.assign('/login?next='+encodeURIComponent(next));}catch{setError('Unable to sign out. Please try again.');}}
 return <main style={{maxWidth:480,margin:'50px auto',padding:24,lineHeight:1.6}}><p>Maia</p><h1>Open your Maia dashboard</h1>
 {state==='loading'&&<p>Checking your account…</p>}
 {state==='mismatch'&&<><p role="alert">This welcome link is for a different Maia account.</p>{signedInEmail&&<p>You’re signed in to Maia as <strong>{signedInEmail}</strong>.</p>}<p>Switch to the Maia account that received the welcome email.</p><button onClick={switchAccount}>Sign out and switch account</button></>}
 {state==='signed_out'&&<><p>Use the Maia email and password you chose when you created your studio.</p><a href={'/login?next='+encodeURIComponent(next)}>Sign in to Maia</a></>}
 <p role="alert">{error}</p></main>;
}
