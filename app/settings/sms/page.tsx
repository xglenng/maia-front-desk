'use client';
import {useEffect,useRef,useState} from 'react';
import PhoneSetup from '@/components/sms/phone-setup';
import MessagingRegistration from '@/components/sms/toll-free-registration';
import ConsentWorkflow from '@/components/sms/consent-workflow';
import {LegalCustomerSetup} from '@/components/legal-customer-setup';
import {useSession} from '@/components/session-gate';
import TollFreeReview from '@/components/sms/toll-free-review';
import {pendingTollFreeNumber,resolveSmsStep} from '@/packages/onboarding/sms-step';
import './sms.css';
const tabs=[{id:'business',label:'1. Business setup'},{id:'phone',label:'2. Phone setup'},{id:'campaign',label:'3. Messaging verification'},{id:'consent',label:'4. SMS consent'}] as const;
type Tab=typeof tabs[number]['id'];
export default function SmsSettings(){
 const user=useSession();
 if(!user)return null;
 return <StudioSmsSettings key={`${user.organization_id}:${user.id}`} user={user}/>;
}
function StudioSmsSettings({user}:{user:NonNullable<ReturnType<typeof useSession>>}){
 const [reviewNumber,setReviewNumber]=useState<string|null>(null);
 const [active,setActive]=useState<Tab|null>(null),[visited,setVisited]=useState<Tab[]>([]);
 const [managed,setManaged]=useState(false);
 const [businessReady,setBusinessReady]=useState(false),[smsArtistId,setSmsArtistId]=useState<string>();
 const [resolving,setResolving]=useState(true),[resolveError,setResolveError]=useState(false);
 const nav=useRef<HTMLDivElement>(null);
 const organizationId=user.organization_id;
 function select(id:Tab){setActive(id);setVisited(current=>current.includes(id)?current:[...current,id]);const url=new URL(window.location.href);url.searchParams.set('tab',id);window.history.replaceState(null,'',url);}
 useEffect(()=>{
  const params=new URLSearchParams(window.location.search);
  if(params.get('setup')==='managed'){setManaged(true);return;}
  const tab=tabs.find(item=>item.id===params.get('tab'))?.id;
  if(tab && tab!=='campaign'){setActive(tab);setVisited([tab]);setResolving(false);return;}
  let cancelled=false;
  const q=`organizationId=${encodeURIComponent(organizationId)}`;
  const read=async(url:string)=>{const response=await fetch(url,{cache:'no-store'});return {status:response.status,ok:response.ok,data:await response.json()};};
  (async()=>{
   try{
    const phone=await read(`/api/twilio/status?${q}`);
    if(cancelled)return;
    if(!phone.ok)throw new Error('status');
    const pending=pendingTollFreeNumber(phone.data.artists);
    if(pending){setReviewNumber(pending);setResolving(false);return;}
    if(tab==='campaign'){setActive(tab);setVisited([tab]);setResolving(false);return;}
    const [legal,registration]=await Promise.all([read(`/api/compliance/legal-customer/setup?${q}`),read(`/api/compliance/registration?${q}`)]);
    if(!legal.ok||(!registration.ok&&registration.status!==404))throw new Error('status');
    const profile=registration.ok?registration.data.profile:null;
    const step=resolveSmsStep({legalSetup:legal.data,phones:phone.data.artists,registration:profile?{status:profile.status,readiness:profile.readiness,consentFormsReady:(registration.data.consentForms??[]).length>0&&registration.data.consentForms.every((form:{ready:boolean})=>form.ready)}:null});
    if(cancelled)return;
    setActive(step);setVisited(current=>current.includes(step)?current:[...current,step]);setResolving(false);
   }catch{
    if(cancelled)return;
    setResolveError(true);setResolving(false);
   }
  })();
  return ()=>{cancelled=true;};
 },[organizationId]);
 if(reviewNumber)return <main className="sms-setup">
  <a href="/settings">← Settings</a>
  <h1>SMS settings</h1>
  <TollFreeReview number={reviewNumber}/>
 </main>;
 if(!managed&&resolving)return <main className="sms-setup"><p role="status">Checking SMS status…</p></main>;
 if(managed)return <main className="sms-setup">
  <a href="/settings?welcome=texting">← Continue setting up your studio</a>
  <h1>Shared studio texting</h1>
  <MessagingRegistration managed/>
 </main>;
 return <main className="sms-setup"><a href="/settings">← Settings</a><h1>SMS setup</h1><p>Start by confirming your legal business and linking its live Twilio account. Then set up a number, register messaging, and configure client opt-in.</p><div ref={nav} className="sms-setup-tabs" role="tablist" aria-label="SMS setup sections" onKeyDown={event=>{const index=Math.max(0,tabs.findIndex(tab=>tab.id===active));let next:number;if(event.key==='ArrowRight')next=(index+1)%tabs.length;else if(event.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=tabs.length-1;else return;event.preventDefault();select(tabs[next].id);nav.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();}}>{tabs.map(tab=><button key={tab.id} type="button" role="tab" id={`sms-tab-${tab.id}`} aria-controls={`sms-panel-${tab.id}`} aria-selected={active===tab.id} tabIndex={(active??tabs[0].id)===tab.id?0:-1} onClick={()=>select(tab.id)}>{tab.label}</button>)}</div>{active===null&&<p role="status" className="sms-setup-status">{resolveError?"Maia couldn't find your current setup step. Choose a section above to continue.":null}</p>}{tabs.map(tab=><div role="tabpanel" id={`sms-panel-${tab.id}`} aria-labelledby={`sms-tab-${tab.id}`} key={tab.id} hidden={active!==tab.id} tabIndex={0}>{visited.includes(tab.id)&&(tab.id==='business'?<section><h2>Business setup</h2><p>Complete the legal business identity and live Twilio account connection before creating a number.</p>{user?.organization_id&&<LegalCustomerSetup organizationId={user.organization_id} onReadyChange={setBusinessReady}/>}{businessReady&&<button type="button" onClick={()=>select('phone')}>Continue to phone setup →</button>}</section>:tab.id==='phone'?<PhoneSetup embedded onArtistChange={setSmsArtistId}/>:tab.id==='campaign'?<MessagingRegistration artistId={smsArtistId}/>:<ConsentWorkflow embedded/>)}</div>)}{user?.role==='OWNER'&&<p><a href="/settings/sms?setup=managed">Set up texting for me →</a></p>}<p className="sms-setup-related"><a href="/compliance">Business information &amp; legal pages →</a><a href="/settings/automations">Message timing &amp; reminders →</a></p></main>;
}
