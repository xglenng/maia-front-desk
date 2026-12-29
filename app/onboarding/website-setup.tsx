'use client';
import {useEffect,useState} from 'react';
import {PrimaryIndustrySelect} from '@/components/primary-industry-select';
import {suggestedStaffTerm,type Industry,type IndustrySettingsValue} from '@/packages/onboarding/industry';
import {useSession} from '@/components/session-gate';
import WebsiteRequestForms from './website-request-forms';
import {afterWebsiteSetupHref,websiteSetupResume} from '@/packages/onboarding/website-setup-policy';
import WebsiteDesignEditor from '@/components/website-design-editor';
import StudioLogoSetting from '../settings/studio/studio-logo-setting';
import '@/components/mobile-flow.css';
type Profile={publicName:string|null;publicPhone:string|null;publicEmail:string|null;website:string|null;timezone:string};
export default function WebsiteSetup(){
 const user=useSession();const [profile,setProfile]=useState<Profile|null>(null),[step,setStep]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [requestFormsReady,setRequestFormsReady]=useState(false);
 const [websiteSetup,setWebsiteSetup]=useState<{hasServices:boolean;hasAvailability:boolean}|null>(null);
 const [settings,setSettings]=useState<IndustrySettingsValue|null>(null);
 const [selectedIndustry,setSelectedIndustry]=useState<Industry|''>('');
 const organizationId=user?.organization_id;
 useEffect(()=>{
  if(!organizationId)return;
  const controller=new AbortController();
  setSettings(null);
  setSelectedIndustry('');
  setWebsiteSetup(null);
  const read=(path:string)=>fetch(path,{cache:'no-store',signal:controller.signal}).then(async response=>{
   const body=await response.json();
   if(!response.ok)throw Error(body.error||'Unable to check website setup.');
   return body;
  });
  Promise.all([read('/api/studio/industry'),read('/api/onboarding/readiness')]).then(([industry,readiness])=>{
   if(controller.signal.aborted)return;
   setSettings(industry.settings);
   setWebsiteSetup(readiness.readiness.websiteSetup);
  }).catch(reason=>{
   if(!controller.signal.aborted)setError(reason instanceof Error?reason.message:'Unable to check website setup.');
  });
  return ()=>controller.abort();
 },[organizationId]);
 async function saveIndustry(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!settings||!selectedIndustry||busy)return;
  setBusy(true);
  setError('');
  try {
   const industries=[selectedIndustry];
   const response=await fetch('/api/studio/industry',{
    method:'PUT',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...settings,industries,staffTerm:suggestedStaffTerm(industries)}),
   });
   const body=await response.json();
   if(!response.ok)throw Error(body.error||'Unable to save your industry.');
   setSettings(body.settings);
   window.dispatchEvent(new Event('maia-industry-settings'));
  }catch(reason){
   setError(reason instanceof Error?reason.message:'Unable to save your industry.');
  }finally{
   setBusy(false);
  }
 }
 const key=user?`maia:website-setup:v2:${user.organization_id}:${user.id}`:'';
 useEffect(()=>{if(!user)return;try{setStep(websiteSetupResume(localStorage.getItem(key),localStorage.getItem(`maia:website-setup:${user.organization_id}:${user.id}`)));}catch{}void fetch(`/api/studio/config?organizationId=${user.organization_id}`,{cache:'no-store'}).then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error||'Unable to load your website.');setProfile({...b.profile,publicName:b.profile.publicName||''});}).catch(e=>setError(e.message));},[key]);
 function move(next:number){setStep(next);try{localStorage.setItem(key,String(next));}catch{}}
 async function next(){if(!user||!profile||busy)return;if(step===2){if(requestFormsReady)move(3);return;}setBusy(true);setError('');try{const r=await fetch('/api/studio/config',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({organizationId:user.organization_id,profile:{...profile,publicName:profile.publicName?.trim()||null,publicPhone:profile.publicPhone?.trim()||null,publicEmail:profile.publicEmail?.trim()||null}})});const b=await r.json();if(!r.ok)throw Error(typeof b.error==='string'?b.error:'Check your website details.');move(step+1);}catch(e){setError(e instanceof Error?e.message:'Unable to save.');}finally{setBusy(false);}}
 const url=user?.organization_slug?`/a/${encodeURIComponent(user.organization_slug)}`:'';
 if(!websiteSetup||!websiteSetup.hasServices||!websiteSetup.hasAvailability)return <div className="flow-surface"><main className="maia-flow">
  <header><span>Website setup</span><a href="/" aria-label="Close setup">×</a></header>
  {websiteSetup?<><h1>Set up services and hours first</h1><p>Add a service and set bookable hours for the provider who offers it.</p>
   <footer>
    {!websiteSetup.hasServices&&<a className="flow-primary" href="/onboarding?step=studio&amp;item=services">Set up services</a>}
    {!websiteSetup.hasAvailability&&<a className={websiteSetup.hasServices?'flow-primary':'flow-secondary'} href="/onboarding?step=calendar&amp;item=scheduling">Set bookable hours</a>}
   </footer></>:error?<p role="alert" className="flow-error">{error}</p>:<p role="status">Checking your services and hours…</p>}
 </main></div>;
 if(!settings||!settings.industries.length)return <div className="flow-surface"><main className="maia-flow">
  <header><span>Website setup</span><a href="/" aria-label="Close setup">×</a></header>
  {settings?<form onSubmit={saveIndustry}>
   <h1>What kind of business do you run?</h1>
   <p>Maia uses your industry to suggest request forms and tailor your website.</p>
   <label>Business industry <PrimaryIndustrySelect value={selectedIndustry} onChange={setSelectedIndustry}/></label>
   <button type="submit" className="flow-primary" disabled={busy||!selectedIndustry}>{busy?'Saving…':'Continue'}</button>
  </form>:!error&&<p role="status">Loading your business settings…</p>}
  {error&&<p role="alert" className="flow-error">{error}</p>}
 </main></div>;
 return <div className="flow-surface"><main className={`maia-flow ${step===4?'flow-success':''}`}><header><button type="button" aria-label="Previous step" disabled={!step||busy} onClick={()=>move(step-1)}>←</button><span>Website setup</span><a href="/" aria-label="Close setup">×</a></header>{step<4&&<><progress value={step+1} max={4}/><span className="flow-count">{step+1} / 4</span></>}
 {error&&<p role="alert" className="flow-error">{error}</p>}{!profile&&!error&&<p role="status">Loading your website…</p>}
 {profile&&<>{step===0&&<><h1>What’s the name of your business?</h1><p>Make it yours. You can update these details later in Settings.</p><label>Business name<input autoComplete="organization" maxLength={120} required value={profile.publicName||''} onChange={e=>setProfile({...profile,publicName:e.target.value})}/></label><div className="flow-preview"><small>Your Maia website</small><h2>{profile.publicName||'Your studio'}</h2><p>A place for clients to get to know your business.</p></div></>}
 {step===1&&<><h1>Make your website feel like you.</h1><p>Add your logo and the contact details clients can use.</p><StudioLogoSetting website/><WebsiteDesignEditor/><label>Public email<input type="email" autoComplete="email" value={profile.publicEmail||''} onChange={e=>setProfile({...profile,publicEmail:e.target.value})}/></label><label>Public phone<input type="tel" autoComplete="tel" value={profile.publicPhone||''} onChange={e=>setProfile({...profile,publicPhone:e.target.value})}/></label></>}
 {step===2&&<WebsiteRequestForms onReady={setRequestFormsReady}/>}
 {step===3&&<><h1>Your website address</h1><p>Your studio already has a unique Maia address. Keep it handy to share with clients.</p><div className="flow-address">{typeof window!=='undefined'?window.location.origin:''}{url}</div><div className="flow-preview"><small>{user?.organization_slug}</small><h2>{profile.publicName}</h2><p>Your contact details, location, FAQs, and published request forms appear here as you add them.</p></div></>}
 {step===4&&<><div className="flow-symbol" aria-hidden="true">✓</div><h1>Congratulations, you have a new website!</h1><p>You can update it anytime in Studio settings. Only request forms you have reviewed and published appear on the website. Payment setup is separate.</p><div className="flow-address">{typeof window!=='undefined'?window.location.origin:''}{url}</div><footer><a className="flow-primary" href={afterWebsiteSetupHref}>Continue studio setup</a><button type="button" className="flow-secondary" onClick={()=>move(2)}>Manage request forms</button>{url&&<a className="flow-secondary" href={`${url}?from=studio&websiteSetup=1`}>View website</a>}<a className="flow-secondary" href="/">Back to dashboard</a></footer></>}
 {step<4&&<footer className="flow-fixed"><button className="flow-primary" disabled={busy||(step===2?!requestFormsReady:!profile.publicName?.trim())} onClick={()=>void next()}>{busy?'Saving…':step===3?'Finish website':'Next'}</button>{step===2?<button type="button" className="flow-secondary" disabled={busy} onClick={()=>move(3)}>Skip for now</button>:<a className="flow-secondary" href={afterWebsiteSetupHref}>Skip for now</a>}</footer>}</>}
 </main></div>;
}
