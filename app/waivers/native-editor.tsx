'use client';
import {websiteSetupHref} from '@/packages/onboarding/website-setup-policy';
import {usePlanFeatures} from '@/components/plan-features';
import {useEffect,useRef,useState} from 'react';
import ConsentPlanNotice from './consent-plan-notice';
import ClientFormPreview from './client-form-preview';
import FormNotificationSettings from './form-notification-settings';
import {buildIndustryIntake,industryIntakeTemplates,type IntakeStarterKind} from '@/packages/waivers/industry-intake';
import QuestionBuilder from './question-builder';
import {nativeDefinition} from '@/packages/waivers/forms';
import {buildConsentStarter,consentStarterMetadata,consentStarterReferences,isConsentStarter,type ConsentStarterKind} from '@/packages/waivers/consent-starters';
import {buildRequestStarter,requestStarterMetadata,type RequestStarterKind} from '@/packages/waivers/request-starters';
import {consentCatalog,suggestedStarters} from '@/packages/waivers/starter-catalog';
import type {Industry} from '@/packages/onboarding/industry';
import {requestDefinition,type RequestDefinition,type RequestField} from '@/packages/waivers/request-forms';
import {manualIndustrySchema,matchesManualService,type ManualIndustry} from '@/packages/waivers/manual-consent';
import {isConsentService} from '@/packages/waivers/selection';
import type {WaiverAudience} from '@/packages/waivers/selection';

type FormStarterKind=ConsentStarterKind|RequestStarterKind|IntakeStarterKind|'LASHES_REQUEST_STARTER';
type ArtistProfile={id:string;name:string};
export type SavedRequestForm={id:string;artistId:string;name:string;requestType:RequestStarterKind;definition:RequestDefinition;version:number;active:boolean;url:string};
export default function NativeEditor({currentArtist,artistProfileCount,studioBrand,studioLogoAssetId,studioLogoAvailable,busy,onSaved,initialRequest,initialPurpose,draftRequest=false,guided=false,importText=false,services=[]}:{
 currentArtist:ArtistProfile|null;artistProfileCount:number;studioBrand:string;studioLogoAssetId:string|null;studioLogoAvailable:boolean;busy:boolean;onSaved:(purpose:'REQUEST'|'CONSENT')=>Promise<void>;
 guided?:boolean; importText?:boolean; services?:{id:string;name:string;artistId:string;serviceType?:string}[];
 initialRequest?:SavedRequestForm;initialPurpose?:'CONSENT'|'REQUEST';draftRequest?:boolean;
}) {
 const features=usePlanFeatures();
 const [name,setName]=useState(initialRequest?.name||''),[body,setBody]=useState(initialRequest?.definition.body||''),[audience,setAudience]=useState<WaiverAudience>('ANY');
 const [saving,setSaving]=useState(false),[message,setMessage]=useState('');
 const [fields,setFields]=useState<RequestField[]>(initialRequest?.definition.fields||[]),[brand,setBrand]=useState('');
 const [requestKind,setRequestKind]=useState<RequestStarterKind|null>(initialRequest?.requestType||null);
 const [specialties,setSpecialties]=useState<{industries:Industry[];consentFormsEnabled:boolean;requestFormsEnabled:boolean}|null>(null);
 const [selectedPurpose,setSelectedPurpose]=useState<'CONSENT'|'REQUEST'|null>(null);
 const [stage,setStage]=useState<'start'|'import'|'build'|'delivery'>(guided?(importText?'import':'start'):'build');
 const [importedText,setImportedText]=useState('');
 const [importError,setImportError]=useState('');
 const [serviceId,setServiceId]=useState('');
 const [consentActive,setConsentActive]=useState(true);
 const clientPreview=useRef<HTMLDialogElement>(null);
 const sendSettings=useRef<HTMLDialogElement>(null);
 const [requestActive,setRequestActive]=useState(initialRequest?.active??true);
 const [logoSelected,setLogoSelected]=useState(Boolean(initialRequest?.definition.logoAssetId)),[pickerOpen,setPickerOpen]=useState(Boolean(initialPurpose)&&!guided);
 const [currentLogoId,setCurrentLogoId]=useState(initialRequest?.definition.logoAssetId||studioLogoAssetId);
 const [logoFile,setLogoFile]=useState<File|null>(null),[logoProgress,setLogoProgress]=useState<number|null>(null),[logoError,setLogoError]=useState('');
 const [previewing,setPreviewing]=useState(false),[previewUrl,setPreviewUrl]=useState<string|null>(null),[previewError,setPreviewError]=useState('');
 const [nameError,setNameError]=useState(false);
 const nameInput=useRef<HTMLInputElement>(null);
 const previewDialog=useRef<HTMLDialogElement>(null);
 const audienceDialog=useRef<HTMLDialogElement>(null);
 const [pendingAudience,setPendingAudience]=useState<WaiverAudience|null>(null);
 const [preparedFor,setPreparedFor]=useState<{artistId:string;artistName:string;brand:string;manualIndustry?:ManualIndustry}|null>(null);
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
 const manualIndustry=preparedFor?.manualIndustry;
 const bindingChanged=Boolean(preparedFor&&(!currentArtist||preparedFor.artistId!==currentArtist.id||preparedFor.brand!==brand.trim()));
 useEffect(()=>{if(previewUrl)previewDialog.current?.showModal();},[previewUrl]);
 useEffect(()=>()=>{if(previewUrl)URL.revokeObjectURL(previewUrl);},[previewUrl]);
 function startBlank(purpose:'CONSENT'|'REQUEST') {
  if(purpose==='REQUEST') {
   setRequestKind('GENERAL_REQUEST');
   setFields(buildRequestStarter('GENERAL_REQUEST').fields.slice(0,3));
  }
  setStage('build');
 }
 async function readImport(file:File|undefined) {
  if(!file)return;
  setImportError('');
  if(!file.name.toLowerCase().endsWith('.txt')||file.size>120000){setImportError('Choose a plain-text file under 120 KB.');return;}
  try {
   const text=await file.text();
   if(!text.trim()||text.length>30000||text.includes('\0')) throw Error('The text file must contain 1–30,000 readable characters.');
   setImportedText(text);
  } catch(error) {setImportError(error instanceof Error?error.message:'Unable to open this text file.');}
 }
 function loadStarter(kind:FormStarterKind,starterBrand:string) {
  setMessage('');
  try {
   if(!currentArtist)throw Error('Ask the studio owner to create an artist profile and link it to your sign-in before creating a form.');
   const requestStarter=requestStarterMetadata.find(item=>item.kind===(kind==='LASHES_REQUEST_STARTER'?'GENERAL_REQUEST':kind));
   if(requestStarter){
    const draft=buildRequestStarter(requestStarter.kind);
    if(kind==='LASHES_REQUEST_STARTER'){
     draft.name='Lashes & Brows Request Form';
     draft.fields=draft.fields.map(field=>field.id==='service'?{...field,label:'Requested lash or brow service'}:field);
    }
    setRequestKind(requestStarter.kind);setAudience('ANY');setName(draft.name);setBody(draft.body);setFields(draft.fields);
    setLogoSelected(Boolean(currentLogoId));setPreparedFor(null);setNameError(false);setPickerOpen(false);setStage('build');
    setMessage('Editable request template loaded. Requests are sent to staff for review, not booked automatically.');
    return;
   }
   const intake=industryIntakeTemplates.find(item=>item.kind===kind);
   if(intake){
    const draft=buildIndustryIntake(intake.industry);
    if(manualIndustry){setServiceId('');setConsentActive(true);}
    setRequestKind(null);setName(intake.title);setBody(draft.body);setFields(draft.fields);
    setLogoSelected(Boolean(currentLogoId));setPreparedFor(null);setNameError(false);
    setPickerOpen(false);setStage('build');
    setMessage('Intake template loaded. Review the questions for your studio before saving.');
    return;
   }
   if(!isConsentStarter(kind))throw Error('Unknown template.');
   const draft=buildConsentStarter(kind,starterBrand,currentArtist.name);
   if(audience!=='ANY'&&draft.audience!==audience)throw Error('Choose a template that matches the selected audience.');
   if(audience==='ANY')setAudience(draft.audience);
   setRequestKind(null);setName(draft.name);setBody(draft.definition.body);setFields(draft.definition.fields||[]);
   setNameError(false);
   const industry=manualIndustrySchema.safeParse(consentStarterMetadata.find(item=>item.kind===kind)?.industry).data;
   setServiceId('');
   setConsentActive(!industry);
   setBrand(starterBrand.trim());setPreparedFor({manualIndustry:industry,artistId:currentArtist.id,artistName:currentArtist.name,brand:starterBrand.trim()});setPickerOpen(false);setStage('build');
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
   if(guided&&stage==='build'){setStage('delivery');return;}
   if(manualIndustry && consentActive && !serviceId)throw Error('Choose a matching service or save the form as inactive.');
   const payload=requestKind?(initialRequest?{action:'UPDATE',formId:initialRequest.id,name,definition:parsed.data,version:initialRequest.version,active:requestActive}:{action:'CREATE',name,definition:parsed.data,artistId:currentArtist.id,requestType:requestKind,active:draftRequest?false:requestActive}):{action:'ADD_NATIVE_FORM',manualIndustry,name,definition:parsed.data,artistId:currentArtist.id,audience,serviceId:serviceId||null,active:consentActive};
   const response=await fetch(requestKind?'/api/request-forms':'/api/waiver-integrations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const data=await response.json();
   if(!response.ok)throw Error(typeof data.error==='string'?data.error:'Check the form details.');
   setMessage(requestKind?'Request form saved.':consentActive?'Maia form created. It is ready to assign to appointments.':'Inactive form saved.');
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
  if(manualIndustry){setServiceId('');setConsentActive(true);}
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

 if(!guided&&!features.consentForms&&!requestKind&&currentArtist)return <section className="waiver-card"><h2>Create a client request form</h2><p>Consent forms require Professional or Premium. Client request forms are included with your website.</p><TemplatePicker purpose="REQUEST" specialties={{industries:specialties?.industries||[],consentFormsEnabled:false,requestFormsEnabled:specialties?.requestFormsEnabled??false}} audience={audience} brand={brand} artistName={currentArtist.name} hasEdits={false} onApply={loadStarter} onClose={()=>window.location.assign(draftRequest?websiteSetupHref:'/waivers')}/></section>;
 if(!currentArtist)return <div className="waiver-card" role="alert"><h2>Artist profile needed</h2><p>{artistProfileCount>1?'More than one artist profile is linked to your sign-in. Ask the studio owner to resolve the profile before saving a form.':'No artist profile is linked to your sign-in in this studio. Ask the studio owner to create an artist profile and link it to your user before saving a consent form.'}</p></div>;
 if(guided&&(stage==='start'||stage==='import')) {
  const consentEnabled=features.consentForms && specialties?.consentFormsEnabled && initialPurpose!=='REQUEST';
  const requestEnabled=specialties?.requestFormsEnabled && initialPurpose!=='CONSENT';
  const formTypes: {value:'CONSENT'|'REQUEST'; label:string; description:string}[] = [];
  if(consentEnabled)formTypes.push({value:'CONSENT',label:'Consent form',description:'Collect a client’s acknowledgment and signature.'});
  if(requestEnabled)formTypes.push({value:'REQUEST',label:'Request form',description:'Collect service inquiries through a shareable link.'});
  const purpose=formTypes.find(type=>type.value===selectedPurpose)?.value ?? formTypes[0]?.value;

  return <section className="forms-start" aria-labelledby="forms-start-title">
   <h2 id="forms-start-title">{stage==='start'?'Choose a form type':'Import form text'}</h2>
   {initialPurpose!=='REQUEST'&&(!features.consentForms
    ? <ConsentPlanNotice/>
    : !specialties?.consentFormsEnabled&&<p>Consent forms are turned off in <a href="/settings/studio">business settings</a>.</p>)}
   {formTypes.length>0 ? <fieldset className="forms-purpose-choice">
    <legend>Form type</legend>
    <div className="forms-choice-grid">
     {formTypes.map(type=><label key={type.value}>
      <input type="radio" name="form-purpose" value={type.value} checked={purpose===type.value} onChange={()=>setSelectedPurpose(type.value)} />
      <span><strong>{type.label}</strong><small>{type.description}</small></span>
     </label>)}
    </div>
   </fieldset> : <p>No form types are enabled for this workflow.</p>}
   {stage==='start' ? <>
    <h3>How would you like to start?</h3>
    <div className="forms-choice-grid forms-start-options">
     <button type="button" disabled={!purpose} onClick={()=>{if(purpose)startBlank(purpose);}}>Start from scratch<span>Build a form one question at a time.</span></button>
     <button type="button" disabled={!purpose} onClick={()=>setPickerOpen(true)}>Use a template<span>Choose an editable starter for your industry.</span></button>
     <button type="button" disabled={!purpose} onClick={()=>setStage('import')}>Import text<span>Bring in wording from an existing form.</span></button>
    </div>
   </> : <>
    <p>Paste the wording from an existing form or open a .txt file. Review the text and add any fields clients need to complete.</p>
    <label>Choose a text file<input type="file" accept=".txt,text/plain" onChange={event=>void readImport(event.target.files?.[0])}/></label>
    <label>Form text<textarea rows={8} maxLength={30000} value={importedText} onChange={event=>setImportedText(event.target.value)}/></label>
    {importError&&<p role="alert">{importError}</p>}
    <button type="button" disabled={!purpose||!importedText.trim()} onClick={()=>{if(purpose){setBody(importedText);startBlank(purpose);}}}>Continue to editor</button>
    <button type="button" className="forms-flow-text" onClick={()=>setStage('start')}>Back to start</button>
   </>}
   {message&&<p role="status">{message}</p>}
   {pickerOpen&&specialties&&purpose&&<TemplatePicker purpose={purpose} specialties={specialties} audience={audience} brand={brand} artistName={currentArtist.name} hasEdits={false} onApply={loadStarter} onClose={()=>setPickerOpen(false)}/>}
  </section>;
 }
 return <form className="waiver-card forms-editor" onSubmit={save}>
  <div className="forms-flow-heading">
   <h2>{stage==='delivery'?'Delivery settings':initialRequest?'Edit request form':'Build your form'}</h2>
   <button type="button" onClick={()=>clientPreview.current?.showModal()}>Client preview</button>
  </div>
  <dialog ref={clientPreview} className="forms-flow-dialog forms-preview-dialog" aria-labelledby="client-preview-title">
   <div className="forms-flow-heading"><h2 id="client-preview-title">Client preview</h2><button type="button" onClick={()=>clientPreview.current?.close()}>Close preview</button></div>
   <ClientFormPreview name={name} body={body} fields={fields} logoUrl={logoSelected&&currentLogoId?`/api/public/studio-logo/${currentLogoId}`:null} request={Boolean(requestKind)} minor={audience==='MINOR'}/>
  </dialog>
  {manualIndustry&&(!guided||stage==='delivery')&&<section className="forms-delivery">
   <h3>Manual assignment</h3>
   <p>Choose one matching service to make this form available to staff. Maia won’t send it automatically.</p>
   <label>Use with<select value={serviceId} onChange={event=>{setServiceId(event.target.value);setConsentActive(Boolean(event.target.value));}}>
    <option value="">Save as inactive</option>
    {services.filter(service=>service.artistId===currentArtist.id&&matchesManualService(manualIndustry,service.serviceType)).map(service=><option key={service.id} value={service.id}>{service.name}</option>)}
   </select></label>
   {guided&&<button type="button" className="forms-flow-text" onClick={()=>setStage('build')}>Back to editor</button>}
  </section>}
  {!manualIndustry&&stage==='delivery'&&<section className="forms-delivery">
   <h3>{name}</h3>
   {requestKind ? <><p>Clients can open this form whenever you share its link.</p><label className="check"><input type="checkbox" checked={requestActive} onChange={event=>setRequestActive(event.target.checked)}/> Activate public link</label></> : <>
    <label className="check"><input type="checkbox" checked={consentActive} onChange={event=>setConsentActive(event.target.checked)}/> Available for appointments</label>
    <label>Use with<select value={serviceId} onChange={event=>setServiceId(event.target.value)}><option value="">All services</option>{services.filter(service=>service.artistId===currentArtist.id&&isConsentService(service.serviceType)).map(service=><option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
    <p>Choose how far ahead of appointments Maia sends eligible consent forms for a team member.</p>
    <button type="button" onClick={()=>sendSettings.current?.showModal()}>Set automatic send timing</button>
    <dialog ref={sendSettings} className="forms-flow-dialog" aria-labelledby="forms-send-timing">
     <div className="forms-flow-heading"><h2 id="forms-send-timing">Automatic send timing</h2><button type="button" onClick={()=>sendSettings.current?.close()}>Close</button></div>
     <FormNotificationSettings />
    </dialog>
   </>}
   <button type="button" className="forms-flow-text" onClick={()=>setStage('build')}>Back to editor</button>
  </section>}
  <div hidden={stage==='delivery'}>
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
  <QuestionBuilder isRequest={Boolean(requestKind)} fields={fields} onChange={setFields} name={name} onNameChange={value=>{setName(value);if(value.trim())setNameError(false);}} nameInput={nameInput} nameError={nameError} body={body} onBodyChange={setBody} onUseTemplate={()=>setPickerOpen(true)} onPreview={()=>void preview()} previewDisabled={busy||saving||previewing||logoProgress!==null} templateDisabled={busy||saving||Boolean(initialRequest)} logoAssetId={logoSelected?currentLogoId:null} availableLogoAssetId={currentLogoId} logoAvailable={studioLogoAvailable} logoUrl={currentLogoId?`/api/public/studio-logo/${currentLogoId}`:null} onLogoChange={value=>setLogoSelected(Boolean(value))} logoUpload={<div className="builder-logo-upload"><p>{currentLogoId?'Replacing the logo updates the studio’s saved logo for future forms. Signed forms keep their original logo.':'Upload a JPEG, PNG, or WebP logo up to 2 MB.'}</p><label className="builder-logo-file">{currentLogoId?'Choose replacement logo':'Choose logo'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={logoProgress!==null||!studioLogoAvailable} onChange={event=>{setLogoFile(event.target.files?.[0]||null);event.target.value='';setLogoError('');}}/></label>{logoFile&&<p>Selected: {logoFile.name}</p>}<button type="button" className="routing-edit" disabled={!logoFile||logoProgress!==null||!studioLogoAvailable} onClick={()=>void uploadLogo()}>{currentLogoId?'Replace logo':'Upload logo'}</button>{logoProgress!==null&&<p role="status">Uploading logo… {logoProgress}%</p>}{logoError&&<p role="alert">{logoError} Select a file or try again.</p>}</div>} minorSigner={audience==='MINOR'}/>
  {previewError&&<p role="alert" className="waiver-notice">{previewError} <button type="button" className="secondary" onClick={()=>void preview()} disabled={previewing}>{previewing?'Generating…':'Try again'}</button></p>}
  <dialog ref={previewDialog} className="consent-pdf-preview" aria-labelledby="consent-pdf-title" onCancel={event=>{event.preventDefault();closePreview();}} onClose={()=>setPreviewUrl(null)}>
   <div className="consent-pdf-heading"><h2 id="consent-pdf-title">Draft PDF preview</h2><button type="button" className="secondary" onClick={closePreview}>Close preview</button></div>
   {previewUrl&&<iframe title="Consent form draft PDF preview" src={previewUrl}/>}
   {previewUrl&&<p><a href={previewUrl} target="_blank" rel="noopener noreferrer">Open PDF in a new tab</a></p>}
  </dialog>
  {pickerOpen&&specialties&&<TemplatePicker purpose={requestKind||!features.consentForms||(!guided&&initialPurpose==='REQUEST')?'REQUEST':'CONSENT'} specialties={specialties} audience={audience} brand={brand} artistName={currentArtist.name} hasEdits={Boolean(name||body||fields.length||logoSelected)} onApply={loadStarter} onClose={()=>setPickerOpen(false)}/>}
  {draftRequest&&!initialRequest&&requestKind&&<p>This saves an unpublished draft. Review it, then explicitly publish it to show it on your website.</p>}
  {initialRequest&&<label className="check"><input type="checkbox" checked={requestActive} onChange={event=>setRequestActive(event.target.checked)}/> Publish public request link</label>}
  </div>
  <button disabled={busy||saving||logoProgress!==null}>{saving?'Saving…':initialRequest?'Save changes':guided&&stage==='build'?'Next: delivery settings':draftRequest&&requestKind?'Save request draft':'Create form'}</button>{message&&<p role="status">{message}</p>}
 </form>;
}

function TemplatePicker({specialties,audience,brand,artistName,hasEdits,onApply,onClose,purpose}:{purpose:'CONSENT'|'REQUEST';specialties:{industries:Industry[];consentFormsEnabled:boolean;requestFormsEnabled:boolean};audience:WaiverAudience;brand:string;artistName:string|undefined;hasEdits:boolean;onApply:(kind:FormStarterKind,brand:string)=>string|undefined;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [draftBrand,setDraftBrand]=useState(brand),[pending,setPending]=useState<FormStarterKind|null>(null),[error,setError]=useState('');
 useEffect(()=>{dialog.current?.showModal();},[]);
 function dismiss(){dialog.current?.close();onClose();}
 function apply(kind:FormStarterKind){const failure=onApply(kind,draftBrand);if(failure)setError(failure);else dialog.current?.close();}
 function choose(kind:FormStarterKind){if(hasEdits)setPending(kind);else apply(kind);}
 const title=(kind:FormStarterKind)=>kind==='LASHES_REQUEST_STARTER'?'Lashes & Brows Request Form':industryIntakeTemplates.find(item=>item.kind===kind)?.title||requestStarterMetadata.find(item=>item.kind===kind)?.name||consentStarterMetadata.find(item=>item.kind===kind)?.title||'Form template';
 const suggestions=suggestedStarters(specialties,audience);
 const available=purpose==='REQUEST'?[]:consentCatalog(specialties,audience);
 const intakeTemplates=purpose==='REQUEST'||!specialties.consentFormsEnabled?[]:[
  ...industryIntakeTemplates.filter(item=>specialties.industries.includes(item.industry)),
  ...industryIntakeTemplates.filter(item=>!specialties.industries.includes(item.industry)),
 ];
 const requests=purpose==='CONSENT'||!specialties.requestFormsEnabled?[]:[
  ...suggestions.requests,
  ...requestStarterMetadata.filter(item=>!suggestions.requests.some(suggestion=>suggestion.kind===item.kind)),
 ];
 return <dialog ref={dialog} className="template-picker template-picker-catalog" aria-labelledby="template-picker-title" onCancel={event=>{event.preventDefault();dismiss();}} onKeyDown={event=>{if(event.key==='Escape'&&!event.nativeEvent.isComposing){event.preventDefault();dismiss();}}}>
  <div className="template-picker-header"><h3 id="template-picker-title">{purpose==='CONSENT'?'Consent form templates':'Request form templates'}</h3><button type="button" aria-label="Close template picker" onClick={dismiss}>✕</button></div>
  <div className="template-picker-body">
  {error&&<p role="alert">{error}</p>}
  {pending?<div className="template-picker-confirm"><p>Replace your current unsaved draft with “{title(pending)}”?</p><div><button type="button" className="template-picker-primary" onClick={()=>apply(pending)}>Replace draft</button><button type="button" autoFocus onClick={dismiss}>Keep editing</button></div></div>:<>
   {available.length||requests.length||intakeTemplates.length?<><p>{purpose==='REQUEST'?'Request templates collect inquiries for staff review.':audience==='ADULT'?'Adult templates use your studio and provider names.':audience==='MINOR'?'Minor starters identify the parent or legal guardian as the signer.':'Choosing a consent template sets its audience to match its wording.'} Each is an editable starting point for review before saving.</p>
   {available.length>0&&<label>Brand or studio name<input maxLength={160} value={draftBrand} onChange={event=>setDraftBrand(event.target.value)} placeholder="Your brand name"/></label>}
   {!artistName&&<p role="status">Your artist profile must be linked before applying a template.</p>}
   {available.length>0&&!draftBrand.trim()&&<p role="status">Enter a brand or studio name to apply a template.</p>}
   <div className="template-picker-options">
    {requests.length>0&&<button type="button" disabled={!artistName} onClick={()=>choose('LASHES_REQUEST_STARTER')}><strong>Lashes &amp; Brows Request Form</strong><span>Collect service inquiries for staff review.</span></button>}
    {requests.map(item=><button type="button" key={item.kind} disabled={!artistName} onClick={()=>choose(item.kind)}><strong>{item.name}</strong><span>Inquiry for staff review, without a signature or booking.</span></button>)}
    {available.map(kind=><button type="button" key={kind} disabled={!artistName||!draftBrand.trim()} onClick={()=>choose(kind)}>
     <strong>{title(kind)}</strong>
     <span>{kind.startsWith('MINOR_')?'Minor’s details and consent signed by a parent or legal guardian.':'Service details, acknowledgments and adult consent.'}</span>
    </button>)}
   </div>
   {available.length>0&&<details><summary>About these consent starters</summary><p>Review the wording, risks, age requirements and care instructions for each service before use. A guardian signature alone does not establish eligibility. These templates do not include a medical screening.</p><p>Body art references</p><ul>{consentStarterReferences.map(reference=><li key={reference.url}><a href={reference.url} target="_blank" rel="noreferrer">{reference.name}</a></li>)}</ul></details>}
   {intakeTemplates.length>0&&<details>
    <summary>Client intake templates ({intakeTemplates.length})</summary>
    <p>Collect preferences before a visit. These forms do not include procedure consent.</p>
    <div className="template-picker-options">
    {intakeTemplates.map(item=><button type="button" key={item.kind} disabled={!artistName} onClick={()=>choose(item.kind)}><strong>{item.title}</strong><span>Collect client preferences and a signature before the visit.</span></button>)}
    </div>
   </details>}
   </>:<p>No {purpose==='CONSENT'?'consent':'request'} templates are available for this selection. You can start from scratch instead.</p>}
  </>}
  </div>
 </dialog>;
}
