'use client';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import {useSession} from './session-gate';
import type {StudioFeatures} from '@/packages/billing/features-policy';
const Context=createContext<StudioFeatures|null>(null);
export function usePlanFeatures(){return useContext(Context);}
export default function PlanFeatures({children}:{children:ReactNode}){
 const user=useSession(),path=usePathname();
 const [state,setState]=useState<{org:string;features:StudioFeatures}|null>(null);
 const features=state?.org===user?.organization_id?state?.features||null:null;
 useEffect(()=>{if(!user?.organization_id)return;const abort=new AbortController();
  fetch('/api/billing/features',{cache:'no-store',signal:abort.signal}).then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!abort.signal.aborted)setState({org:user.organization_id,features:data.features});}).catch(()=>{});
  return()=>abort.abort();
 },[user?.organization_id,path]);
 const consentEditor=/^\/waivers\/consent\/[^/]+$/.test(path);
 return <Context.Provider value={features}>{user&&consentEditor&&!features?.consentForms?<main style={{maxWidth:720,margin:'40px auto',padding:24}}><h1>Consent forms</h1><p>{features?'Consent forms are included with Professional and Premium.':'Checking your subscription…'}</p>{features&&<><a href="/settings/billing">View plans</a><p><a href="/waivers/archive">View previously signed forms</a></p></>}</main>:children}</Context.Provider>;
}
