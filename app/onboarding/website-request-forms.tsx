'use client';
import {useCallback,useEffect,useState} from 'react';
import {publicSiteIndustry} from '@/packages/studio/public-site-policy';
import {industryOptions,type Industry} from '@/packages/onboarding/industry';
import {requestTypeLabel} from '@/packages/waivers/request-starters';
type Form={id:string;name:string;requestType:string;active:boolean;version:number;createdAt:string;canRemove:boolean};
export default function WebsiteRequestForms({onReady}:{onReady:(ready:boolean)=>void}){
 const [forms,setForms]=useState<Form[]>([]),[enabled,setEnabled]=useState(false),[types,setTypes]=useState<string[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [removing,setRemoving]=useState<string|null>(null),[actionError,setActionError]=useState('');
 const [industries,setIndustries]=useState<Industry[]>([]);
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{
   const [response,settingsResponse]=await Promise.all([fetch('/api/request-forms',{cache:'no-store'}),fetch('/api/studio/industry',{cache:'no-store'})]);
   const [body,settingsBody]=await Promise.all([response.json(),settingsResponse.json()]);
   if(!response.ok||!settingsResponse.ok)throw Error(body.error||settingsBody.error||'Unable to check your request forms.');
   const list=body.forms as Form[],allowed=publicSiteIndustry(settingsBody.settings.industries).requestTypes;
   setForms(list);setIndustries(settingsBody.settings.industries);setEnabled(settingsBody.settings.requestFormsEnabled);setTypes(allowed);
   onReady(list.length>0);
  }catch(e){onReady(false);setError(e instanceof Error?e.message:'Unable to check your request forms.');}
  finally{setLoading(false);}
 },[onReady]);
 useEffect(()=>{void load();},[load]);
 async function removeDraft(form:Form){
  if(removing||!window.confirm(`Remove “${form.name}” from your drafts?`))return;
  setRemoving(form.id);
  setActionError('');
  try{
   const response=await fetch('/api/request-forms',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'REMOVE_DRAFT',formId:form.id,version:form.version}),
   });
   const body=await response.json();
   if(!response.ok)throw Error(body.error||'Unable to remove the draft.');
   const remaining=forms.filter(item=>item.id!==body.id);
   setForms(remaining);
   onReady(remaining.length>0);
  }catch(reason){setActionError(reason instanceof Error?reason.message:'Unable to remove the draft.');}
  finally{setRemoving(null);}
 }
 return <section className="website-request-forms" aria-label="Website request forms">
  <h1>Add a client request form</h1>
  <p>Let clients tell you which service they want and when. Requests go to your inbox for review; they do not confirm appointments or collect payments.</p>
  <p>You can continue website setup with a saved draft. When you’re ready to collect requests, review your questions and turn on <strong>Publish public request link</strong>.</p>
  {actionError&&<p role="alert" className="flow-error">{actionError}</p>}
  {loading?<p role="status">Checking your request forms…</p>:error?<><p role="alert" className="flow-error">{error}</p><button type="button" className="flow-secondary" onClick={()=>void load()}>Try again</button></>:<>
   <p>Templates for {industryOptions.filter(option=>industries.includes(option.value)).map(option=>option.label).join(', ')}. <a href="/onboarding?advanced=1&step=studio&item=specialties">Change business specialties</a></p>
   {!enabled&&<p>Request forms are turned off. <a href="/onboarding?advanced=1&step=studio&item=specialties">Enable them in business settings</a>, or skip this step.</p>}
   {forms.length?<ul className="website-request-list">{forms.map(form=>{const visible=form.active&&(form.requestType==='GENERAL_REQUEST'||types.includes(form.requestType));return <li key={form.id}><strong>{form.name}</strong><span>{requestTypeLabel(form.requestType)} · {visible?'Published on website':form.active?'Active — not matched to your specialties':'Draft — not published'}</span><a href={`/waivers/requests/${form.id}?websiteSetup=1`}>{form.active?'Edit form':'Review draft'}</a>{!form.active&&<small>Created {new Date(form.createdAt).toLocaleString()}</small>}{form.canRemove&&<button type="button" className="flow-secondary" disabled={removing!==null} onClick={()=>void removeDraft(form)}>{removing===form.id?'Removing…':'Remove draft'}</button>}</li>;})}</ul>:<p>No request forms yet. You can prepare one now or skip and return later.</p>}
   {enabled&&<a className={forms.length?"flow-secondary":"flow-primary"} href="/waivers/new?setup=request&websiteSetup=1">{forms.length?"Prepare another form":"Prepare a request form"}</a>}
  </>}
 </section>;
}
