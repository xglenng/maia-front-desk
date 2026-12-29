'use client';
import {websiteSetupHref} from '@/packages/onboarding/website-setup-policy';
import {usePlanFeatures} from '@/components/plan-features';
import {useEffect,useRef,useState} from 'react';
import QuestionBuilder from './question-builder';
import {nativeDefinition} from '@/packages/waivers/forms';
import {buildConsentStarter,consentStarterReferences,type ConsentStarterKind} from '@/packages/waivers/consent-starters';
import {buildRequestStarter,requestStarterMetadata,type RequestStarterKind} from '@/packages/waivers/request-starters';
import {suggestedStarters} from '@/packages/waivers/starter-catalog';
import type {Industry} from '@/packages/onboarding/industry';
import {requestDefinition,type RequestDefinition,type RequestField} from '@/packages/waivers/request-forms';
import type {WaiverAudience} from '@/packages/waivers/selection';

type ArtistProfile={id:string;name:string};
export type SavedRequestForm={id:string;artistId:string;name:string;requestType:RequestStarterKind;definition:RequestDefinition;version:number;active:boolean;url:string};
export default function NativeEditor({currentArtist,artistProfileCount,studioBrand,studioLogoAssetId,studioLogoAvailable,busy,onSaved,initialRequest,initialPurpose,draftRequest=false}:{
 currentArtist:ArtistProfile|null;artistProfileCount:number;studioBrand:string;studioLogoAssetId:string|null;studioLogoAvailable:boolean;busy:boolean;onSaved:(purpose:'REQUEST'|'CONSENT')=>Promise<void>;
 initialRequest?:SavedRequestForm;initialPurpose?:'CONSENT'|'REQUEST';draftRequest?:boolean;
}) {
 const features=usePlanFeatures();
 const [name,setName]=useState(initialRequest?.name||''),[body,setBody]=useState(initialRequest?.definition.body||''),[audience,setAudience]=useState<WaiverAudience>('ANY');
 const [saving,setSaving]=useState(false),[message,setMessage]=useState('');
 const [fields,setFields]=useState<RequestField[]>(initialRequest?.definition.fields||[]),[brand,setBrand]=useState('');
 const [requestKind,setRequestKind]=useState<RequestStarterKind|null>(initialRequest?.requestType||null);
 const [specialties,setSpecialties]=useState<{industries:Industry[];consentFormsEnabled:boolean;requestFormsEnabled:boolean}|null>(null);
 const [requestActive,setRequestActive]=useState(initialRequest?.active??true);
 const [logoSelected,setLogoSelected]=useState(Boolean(initialRequest?.definition.logoAssetId)),[pickerOpen,setPickerOpen]=useState(Boolean(initialPurpose));
 const [currentLogoId,setCurrentLogoId]=useState(initialRequest?.definition.logoAssetId||studioLogoAssetId);
 const [logoFile,setLogoFile]=useState<File|null>(null),[logoProgress,setLogoProgress]=useState<number|null>(null),[logoError,setLogoError]=useState('');
 const [previewing,setPreviewing]=useState(false),[previewUrl,setPreviewUrl]=useState<string|null>(null),[previewError,setPreviewError]=useState('');
 const [nameError,setNameError]=useState(false);
 const nameInput=useRef<HTMLInputElement>(null);
 const previewDialog=useRef<HTMLDialogElement>(null);
 const audienceDialog=useRef<HTMLDialogElement>(null);
 const [pendingAudience,setPendingAudience]=useState<WaiverAudience|null>(null);
 const [preparedFor,setPreparedFor]=useState<{artistId:string;artistName:string;brand:string}|null>(null);
 useEffect(()=>{setBrand(current=>current||studioBrand);},[studioBrand]);
 useEffect(()=>{const controller=new AbortController();fetch('/api/studio/industry',{cache:'no-store',signal:controller.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load template preferences.');setSpecialties(data.settings);}).catch(error=>{if(!controller.signal.aborted)setMessage(error instanceof Error?error.message:'Unable to load template preferences.');});return()=>controller.abort();},[]);
 async function uploadLogo(){
  if(!logoFile||logoProgress!==null)return;
  setLogoError('');setLogoProgress(0);
  try{
   const data=await new Promise<{assetId:string}>((resolve,reject)=>{
    const request=new XMLHttpRequest();
    request.open('POST','/api/studio/logo');
    request.responseType='json';
    request.upload.onprogress=event=>{if(event.lengthComputable)setLogoProgress(Math.round(event.loaded/event.total*100));};
    request.onload=()=>{if(request.status>=200&&request.status<300&&typeof request.response?.assetId==='string')resolve(request.response);else reject(Error(typeof request.response?.error==='string'?request.response.error:'Unable to upload the logo. Try again.'));};
    request.onerror=()=>reject(Error('Unable to upload the logo. Check your connection and try again.'));
    const payload=new FormData();payload.set('logo',logoFile);request.send(payload);
   });
   setCurrentLogoId(data.assetId);setLogoSelected(true);setLogoFile(null);
  }catch(error){setLogoError(error instanceof Error?error.message:'Unable to upload the logo. Try again.');}
  finally{setLogoProgress(null);}
 }
 const bindingChanged=Boolean(preparedFor&&(!currentArtist||preparedFor.artistId!==currentArtist.id||preparedFor.brand!==brand.trim()));
 useEffect(()=>{if(previewUrl)previewDialog.current?.showModal();},[previewUrl]);
 useEffect(()=>()=>{if(previewUrl)URL.revokeObjectURL(previewUrl);},[previewUrl]);
 function loadStarter(kind:ConsentStarterKind|RequestStarterKind,starterBrand:string) {
  setMessage('');
  try {
   if(!currentArtist)throw Error('Ask the studio owner to create an artist profile and link it to your sign-in before creating a form.');
   const requestStarter=requestStarterMetadata.find(item=>item.kind===kind);
   if(requestStarter){
    const draft=buildRequestStarter(requestStarter.kind);
    setRequestKind(requestStarter.kind);setAudience('ANY');setName(draft.name);setBody(draft.body);setFields(draft.fields);
    setLogoSelected(Boolean(currentLogoId));setPreparedFor(null);setNameError(false);setPickerOpen(false);
    setMessage('Editable request template loaded. Requests are sent to staff for review, not booked automatically.');
    return;
   }
   if(!['TATTOO','PIERCING','MINOR_TATTOO','MINOR_PIERCING'].includes(kind))throw Error('Unknown template.');
   const draft=buildConsentStarter(kind as ConsentStarterKind,starterBrand,currentArtist.name);
   if(audience!=='ANY'&&draft.audience!==audience)throw Error('Choose a template that matches the selected audience.');
   if(audience==='ANY')setAudience(draft.audience);
   setRequestKind(null);setName(draft.name);setBody(draft.definition.body);setFields(draft.definition.fields||[]);
   setNameError(false);
   setBrand(starterBrand.trim());setPreparedFor({artistId:currentArtist.id,artistName:currentArtist.name,brand:starterBrand.trim()});setPickerOpen(false);
   setMessage(audience==='ANY'?`Editable template loaded. Audience set to ${draft.audience==='ADULT'?'Adult':'Minor / guardian'}. Review it for your studio and services before saving.`:'Editable template loaded. Review it for your studio and services before saving.');
  } catch(error) {return error instanceof Error?error.message:'Unable to load template.';}
 }
 async function save(event:React.FormEvent) {
  event.preventDefault();setSaving(true);setMessage('');
  try {
   if(!currentArtist)throw Error('Ask the studio owner to create an artist profile and link it to your sign-in before saving a form.');
   if(!specialties)throw Error('Business form preferences could not be loaded. Reload this page before saving.');
   if(initialPurpose==='REQUEST'&&!requestKind)throw Error('Choose a request template before saving this request form.');
   if(!initialRequest && (requestKind ? !specialties.requestFormsEnabled : !specialties.consentFormsEnabled))throw Error(`Enable ${requestKind?'request':'consent'} forms in business settings before creating a form.`);
   if(bindingChanged)throw Error('Reload the template for the signed-in artist and studio brand before saving.');
   const parsed=requestKind?requestDefinition.safeParse({body,fields,...(logoSelected&&currentLogoId?{logoAssetId:currentLogoId}:{})}):nativeDefinition.safeParse({body,fields,...(logoSelected&&currentLogoId?{logoAssetId:currentLogoId}:{})});
   if(!parsed.success)throw Error(parsed.error.issues[0]?.message||'Check your questions.');
   const payload=requestKind?(initialRequest?{action:'UPDATE',formId:initialRequest.id,name,definition:parsed.data,version:initialRequest.version,active:requestActive}:{action:'CREATE',name,definition:parsed.data,artistId:currentArtist.id,requestType:requestKind,...(draftRequest?{active:false}:{})}):{action:'ADD_NATIVE_FORM',name,definition:parsed.data,artistId:currentArtist.id,audience};
   const response=await fetch(requestKind?'/api/request-forms':'/api/waiver-integrations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const data=await response.json();
   if(!response.ok)throw Error(typeof data.error==='string'?data.error:'Check the form details.');
   setMessage(requestKind?'Request form saved.':'Maia form created. It is ready to assign to appointments.');
   setName('');setBody('');setFields([]);setLogoSelected(false);setPreparedFor(null);await onSaved(requestKind?'REQUEST':'CONSENT');
  } catch(error) {setMessage(error instanceof Error?error.message:'Unable to save.');}
  finally {setSaving(false);}
 }
 async function preview(){
  if(!name.trim()){
   setPreviewError('');setNameError(true);
   nameInput.current?.focus({preventScroll:true});
   nameInput.current?.scrollIntoView({block:'center',inline:'nearest'});
   return;
  }
  setNameError(false);
  setPreviewing(true);setPreviewError('');
  try{
   const parsed=nativeDefinition.safeParse({body,fields,...(logoSelected&&currentLogoId?{logoAssetId:currentLogoId}:{})});
   if(!parsed.success)throw Error(parsed.error.issues[0]?.message||'Check the form details before previewing.');
   const {buildConsentDraftPdf}=await import('@/packages/waivers/draft-preview-pdf');
   const bytes=await buildConsentDraftPdf({name,definition:parsed.data,logoUrl:logoSelected&&currentLogoId?`/api/public/studio-logo/${currentLogoId}`:null,minorSigner:audience==='MINOR'});
   const blobBytes=new ArrayBuffer(bytes.byteLength);
   new Uint8Array(blobBytes).set(bytes);
   const url=URL.createObjectURL(new Blob([blobBytes],{type:'application/pdf'}));
   setPreviewUrl(url);
  }catch(error){setPreviewError(error instanceof Error?error.message:'Unable to generate the PDF preview. Try again.');}
  finally{setPreviewing(false);}
 }
 function closePreview(){
  previewDialog.current?.close();
  setPreviewUrl(null);
 }
 function changeAudience(value:WaiverAudience){
  if(value===audience)return;
  if(preparedFor){setPendingAudience(value);audienceDialog.current?.showModal();}
  else setAudience(value);
 }
 function confirmAudienceChange(){
  if(!pendingAudience)return;
  setAudience(pendingAudience);setName('');setBody('');setFields([]);setLogoSelected(false);
  setPreparedFor(null);setNameError(false);setMessage('');setPreviewError('');
  audienceDialog.current?.close();
 }
 if(!features)return <p role="status">Checking your subscription…</p>;
 if(!specialties&&!initialRequest)return <p role={message?'alert':'status'}>{message||'Loading your studio’s form preferences…'}</p>;
 if(draftRequest&&!initialRequest&&specialties&&!specialties.industries.length)return <section className="waiver-card">
  <h2>Choose your business industry first</h2>
  <p>Maia uses your industry to suggest request forms for the services you offer.</p>
  <a href={websiteSetupHref}>Choose your business industry →</a>
 </section>;

 if(features&&!features.consentForms&&!requestKind&&currentArtist)return <section className="waiver-card"><h2>Create a client request form</h2><p>Consent forms require Professional or Premium. Client request forms are included with your website.</p><TemplatePicker purpose="REQUEST" specialties={{industries:specialties?.industries||[],consentFormsEnabled:false,requestFormsEnabled:specialties?.requestFormsEnabled??false}} audience={audience} brand={brand} artistName={currentArtist.name} hasEdits={false} onApply={loadStarter} onClose={()=>window.location.assign(draftRequest?websiteSetupHref:'/waivers')}/></section>;
 if(!currentArtist)return <div className="waiver-card" role="alert"><h2>Artist profile needed</h2><p>{artistProfileCount>1?'More than one artist profile is linked to your sign-in. Ask the studio owner to resolve the profile before saving a form.':'No artist profile is linked to your sign-in in this studio. Ask the studio owner to create an artist profile and link it to your user before saving a consent form.'}</p></div>;
 return <form className="waiver-card" onSubmit={save}>
  <div className="card-title"><div><h2>{initialRequest?'Edit request form':'Create a Maia form'}</h2><p>{requestKind?'Customers submit requests for staff review. No appointment or payment is created.':'Start with a consent or request template, or write your own.'}</p></div><span className="provider-pill">Maia hosted</span></div>
  <p>Artist profile: <strong>{currentArtist.name}</strong></p>
  {specialties&&(!specialties.consentFormsEnabled||!specialties.requestFormsEnabled)&&<p>Some form capabilities are disabled. Existing forms and links remain available. <a href="/settings/studio">Review business settings</a>.</p>}
  {preparedFor&&<p>Draft prepared for <strong>{preparedFor.artistName}</strong> at <strong>{preparedFor.brand}</strong>.</p>}
  {bindingChanged&&<p role="alert">Studio brand changed. Reload the template before saving so its wording uses the current brand.</p>}
  {!requestKind&&<label>Audience<select value={audience} onChange={event=>{const value=event.target.value;if(value==='ADULT'||value==='ANY'||value==='MINOR')changeAudience(value);}}><option value="ADULT">Adult</option><option value="ANY">All</option><option value="MINOR">Minor / guardian</option></select></label>}
  <dialog ref={audienceDialog} className="template-picker" aria-labelledby="change-audience-title" onClose={()=>setPendingAudience(null)}>
   <h3 id="change-audience-title">Change audience?</h3>
   <p>Changing the audience will clear the current template draft, including your edits and selected logo. Start a blank form for the new audience?</p>
   <div className="template-picker-confirm"><div><button type="button" className="template-picker-primary" onClick={confirmAudienceChange}>Clear draft and change audience</button><button type="button" autoFocus onClick={()=>audienceDialog.current?.close()}>Keep editing</button></div></div>
  </dialog>
  {requestKind?<p>A phone number does not grant SMS marketing consent. Review your response time and deposit wording before sharing the link.</p>:<p>Use wording approved for your studio, services, and local requirements. For minors, include the appropriate guardian wording. Photo ID uploads can be optional or required. Medical questionnaires are not included, and signing does not opt a client into SMS.</p>}
  <QuestionBuilder isRequest={Boolean(requestKind)} fields={fields} onChange={setFields} name={name} onNameChange={value=>{setName(value);if(value.trim())setNameError(false);}} nameInput={nameInput} nameError={nameError} body={body} onBodyChange={setBody} onUseTemplate={()=>setPickerOpen(true)} onPreview={()=>void preview()} previewDisabled={busy||saving||previewing||logoProgress!==null} templateDisabled={busy||saving||Boolean(initialRequest)} logoAssetId={logoSelected?currentLogoId:null} availableLogoAssetId={currentLogoId} logoAvailable={studioLogoAvailable} logoUrl={currentLogoId?`/api/public/studio-logo/${currentLogoId}`:null} onLogoChange={value=>setLogoSelected(Boolean(value))} logoUpload={<div className="builder-logo-upload"><p>{currentLogoId?'Replacing the logo updates the studio’s saved logo for future forms. Signed forms keep their original logo.':'Upload a JPEG, PNG, or WebP logo up to 2 MB.'}</p><label>{currentLogoId?'Choose replacement logo':'Choose logo'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={logoProgress!==null||!studioLogoAvailable} onChange={event=>{setLogoFile(event.target.files?.[0]||null);event.target.value='';setLogoError('');}}/></label>{logoFile&&<p>Selected: {logoFile.name}</p>}<button type="button" className="routing-edit" disabled={!logoFile||logoProgress!==null||!studioLogoAvailable} onClick={()=>void uploadLogo()}>{currentLogoId?'Replace logo':'Upload logo'}</button>{logoProgress!==null&&<p role="status">Uploading logo… {logoProgress}%</p>}{logoError&&<p role="alert">{logoError} Select a file or try again.</p>}</div>} minorSigner={audience==='MINOR'}/>
  {previewError&&<p role="alert" className="waiver-notice">{previewError} <button type="button" className="secondary" onClick={()=>void preview()} disabled={previewing}>{previewing?'Generating…':'Try again'}</button></p>}
  <dialog ref={previewDialog} className="consent-pdf-preview" aria-labelledby="consent-pdf-title" onCancel={event=>{event.preventDefault();closePreview();}} onClose={()=>setPreviewUrl(null)}>
   <div className="consent-pdf-heading"><h2 id="consent-pdf-title">Draft PDF preview</h2><button type="button" className="secondary" onClick={closePreview}>Close preview</button></div>
   {previewUrl&&<iframe title="Consent form draft PDF preview" src={previewUrl}/>}
   {previewUrl&&<p><a href={previewUrl} target="_blank" rel="noopener noreferrer">Open PDF in a new tab</a></p>}
  </dialog>
  {pickerOpen&&specialties&&<TemplatePicker purpose={initialPurpose} specialties={specialties} audience={audience} brand={brand} artistName={currentArtist.name} hasEdits={Boolean(name||body||fields.length||logoSelected)} onApply={loadStarter} onClose={()=>setPickerOpen(false)}/>}
  {draftRequest&&!initialRequest&&requestKind&&<p>This saves an unpublished draft. Review it, then explicitly publish it to show it on your website.</p>}
  {initialRequest&&<label className="check"><input type="checkbox" checked={requestActive} onChange={event=>setRequestActive(event.target.checked)}/> Publish public request link</label>}
  <button disabled={busy||saving||logoProgress!==null}>{saving?'Saving…':initialRequest?'Save changes':draftRequest&&requestKind?'Save request draft':'Create form'}</button>{message&&<p role="status">{message}</p>}
 </form>;
}

function TemplatePicker({specialties,audience,brand,artistName,hasEdits,onApply,onClose,purpose}:{purpose?:'CONSENT'|'REQUEST';specialties:{industries:Industry[];consentFormsEnabled:boolean;requestFormsEnabled:boolean};audience:WaiverAudience;brand:string;artistName:string|undefined;hasEdits:boolean;onApply:(kind:ConsentStarterKind|RequestStarterKind,brand:string)=>string|undefined;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [draftBrand,setDraftBrand]=useState(brand),[pending,setPending]=useState<ConsentStarterKind|RequestStarterKind|null>(null),[error,setError]=useState('');
 useEffect(()=>{dialog.current?.showModal();},[]);
 function dismiss(){dialog.current?.close();onClose();}
 function apply(kind:ConsentStarterKind|RequestStarterKind){const failure=onApply(kind,draftBrand);if(failure)setError(failure);else dialog.current?.close();}
 function choose(kind:ConsentStarterKind|RequestStarterKind){if(hasEdits)setPending(kind);else apply(kind);}
 const title=(kind:ConsentStarterKind|RequestStarterKind)=>requestStarterMetadata.find(item=>item.kind===kind)?.name|| (kind==='TATTOO'?'Tattoo consent · adult':kind==='PIERCING'?'Piercing consent · adult':kind==='MINOR_TATTOO'?'Minor Tattoo Consent':'Minor Piercing Consent');
 const suggestions=suggestedStarters(specialties,audience);
 const available=purpose==='REQUEST'?[]:suggestions.consent;
 const requests=purpose==='CONSENT'||!specialties.requestFormsEnabled?[]:[...suggestions.requests,...requestStarterMetadata.filter(item=>item.kind==='GENERAL_REQUEST'&&!suggestions.requests.some(suggestion=>suggestion.kind===item.kind))];
 return <dialog ref={dialog} className="template-picker" aria-labelledby="template-picker-title" onCancel={event=>{event.preventDefault();dismiss();}} onKeyDown={event=>{if(event.key==='Escape'&&!event.nativeEvent.isComposing){event.preventDefault();dismiss();}}}>
  <div className="template-picker-header"><h3 id="template-picker-title">Use a template</h3><button type="button" aria-label="Close template picker" onClick={dismiss}>✕</button></div>
  {error&&<p role="alert">{error}</p>}
  {pending?<div className="template-picker-confirm"><p>Replace your current unsaved draft with “{title(pending)}”?</p><div><button type="button" className="template-picker-primary" onClick={()=>apply(pending)}>Replace draft</button><button type="button" autoFocus onClick={dismiss}>Keep editing</button></div></div>:<>
   {available.length||requests.length?<><p>{purpose==='REQUEST'?'Request templates collect inquiries for staff review.':audience==='ADULT'?'Adult starters use your studio and artist’s names.':audience==='MINOR'?'Minor starters identify the parent or legal guardian as the signer.':'Choosing a consent template sets its audience to match its wording.'} Each is an editable starting point for review before saving.</p>
   <label>Brand or studio name<input maxLength={160} value={draftBrand} onChange={event=>setDraftBrand(event.target.value)} placeholder="Your brand name"/></label>
   {!artistName&&<p role="status">Your artist profile must be linked before applying a template.</p>}
   {!draftBrand.trim()&&<p role="status">Enter a brand or studio name to apply a template.</p>}
   <div className="template-picker-options">
    {requests.map(item=><button type="button" key={item.kind} disabled={!artistName} onClick={()=>choose(item.kind)}><strong>{item.name}</strong><span>Inquiry for staff review, without a signature or booking.</span></button>)}
    {available.includes('TATTOO')&&<button type="button" disabled={!artistName||!draftBrand.trim()} onClick={()=>choose('TATTOO')}><strong>Tattoo consent · adult</strong><span>Adult tattoo procedure details, risks, aftercare, and consent.</span></button>}
    {available.includes('PIERCING')&&<button type="button" disabled={!artistName||!draftBrand.trim()} onClick={()=>choose('PIERCING')}><strong>Piercing consent · adult</strong><span>Adult piercing procedure details, risks, aftercare, and consent.</span></button>}
    {available.includes('MINOR_TATTOO')&&<button type="button" disabled={!artistName||!draftBrand.trim()} onClick={()=>choose('MINOR_TATTOO')}><strong>Minor Tattoo Consent</strong><span>Editable starting point for studio review, including the minor’s details and parent or legal guardian consent and signature.</span></button>}
    {available.includes('MINOR_PIERCING')&&<button type="button" disabled={!artistName||!draftBrand.trim()} onClick={()=>choose('MINOR_PIERCING')}><strong>Minor Piercing Consent</strong><span>Editable starting point for studio review, including the minor’s details and parent or legal guardian consent and signature.</span></button>}
   </div>
   {purpose!=='REQUEST'&&<details><summary>About these starters</summary><p>These editable examples cover procedure details, risk acknowledgment, voluntary consent, questions, aftercare, and optional photo or apprentice permission. Review them for your services and local requirements before use. They include an optional photo ID element; select it to require an upload if your studio needs it. They do not include medical questionnaires or staff-only records.</p><p>Reference examples:</p><ul>{consentStarterReferences.map(reference=><li key={reference.url}><a href={reference.url} target="_blank" rel="noreferrer">{reference.name}</a></li>)}</ul></details>}
   </>:<p>No templates are available for the selected audience. Build a custom form and review its wording before saving.</p>}
  </>}
 </dialog>;
}
