'use client';
import {useCallback,useEffect,useState} from 'react';
import {publicSiteIndustry} from '@/packages/studio/public-site-policy';
import {requestTypeLabel} from '@/packages/waivers/request-starters';
type Form={id:string;name:string;requestType:string;active:boolean};
export default function WebsiteRequestForms({onReady}:{onReady:(ready:boolean)=>void}){
 const [forms,setForms]=useState<Form[]>([]),[enabled,setEnabled]=useState(false),[types,setTypes]=useState<string[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{
   const [response,settingsResponse]=await Promise.all([fetch('/api/request-forms',{cache:'no-store'}),fetch('/api/studio/industry',{cache:'no-store'})]);
   const [body,settingsBody]=await Promise.all([response.json(),settingsResponse.json()]);
   if(!response.ok||!settingsResponse.ok)throw Error(body.error||settingsBody.error||'Unable to check your request forms.');
   const list=body.forms as Form[],allowed=publicSiteIndustry(settingsBody.settings.industries).requestTypes;
   setForms(list);setEnabled(settingsBody.settings.requestFormsEnabled);setTypes(allowed);
   onReady(list.some(form=>form.active&&(form.requestType==='GENERAL_REQUEST'||allowed.some(type=>type===form.requestType))));
  }catch(e){onReady(false);setError(e instanceof Error?e.message:'Unable to check your request forms.');}
  finally{setLoading(false);}
 },[onReady]);
 useEffect(()=>{void load();},[load]);
 return <section className="website-request-forms" aria-label="Website request forms">
  <h1>Add a client request form</h1>
  <p>Let clients tell you which service they want and when. Requests go to your inbox for review; they do not confirm appointments or collect payments.</p>
  <p>Save a draft, review the questions, then turn on <strong>Publish public request link</strong> when you are ready. Only published forms appear on your website.</p>
  {loading?<p role="status">Checking your request forms…</p>:error?<><p role="alert" className="flow-error">{error}</p><button type="button" className="flow-secondary" onClick={()=>void load()}>Try again</button></>:<>
   {!enabled&&<p>Request forms are turned off. <a href="/onboarding?advanced=1&step=studio&item=specialties">Enable them in business settings</a>, or skip this step.</p>}
   {forms.length?<ul className="website-request-list">{forms.map(form=>{const visible=form.active&&(form.requestType==='GENERAL_REQUEST'||types.includes(form.requestType));return <li key={form.id}><strong>{form.name}</strong><span>{requestTypeLabel(form.requestType)} · {visible?'Published on website':form.active?'Active — not matched to your specialties':'Draft — not published'}</span><a href={`/waivers/requests/${form.id}?websiteSetup=1`}>{visible?'Edit form':'Review and publish'}</a></li>;})}</ul>:<p>No request forms yet. You can prepare one now or skip and return later.</p>}
   {enabled&&<a className="flow-primary" href="/waivers/new?setup=request&websiteSetup=1">Prepare a request form</a>}
  </>}
 </section>;
}
