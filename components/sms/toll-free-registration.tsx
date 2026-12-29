'use client';
import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {useSession} from '@/components/session-gate';
import { hostedAppointmentMessaging } from '@/packages/compliance/toll-free-hosted-messaging';
import { generatePrivacyPolicy, generateTerms } from '@/packages/compliance/legal-pages';
import { normalizePhone } from '@/packages/consent/normalize-phone';
import { LegalDocument } from '@/components/legal-document';
import CampaignRegistration from './campaign-registration';
import {isUsTollFreeNumber} from '@/packages/integrations/phone-number-type';
type StudioSmsPrefill = {
  fields: Partial<Record<string, string>>;
  customerType: 'STUDIO' | 'INDEPENDENT_BUSINESS' | null;
  hasSavedEin: boolean;
  needsVerificationWebsite?: boolean;
  needsVerificationPhone?: boolean;
  hostedVerificationAvailable?: boolean;
  optInFormUrl: string | null;
  optInDisclosure: string | null;
};
type PolicyDraft = { id: string; type: 'PRIVACY' | 'TERMS'; title: string; effectiveDate: string; content: string; status: string };
function signupPolicyInput(form: FormData) {
 const value = (key: string) => String(form.get(key) || '').trim();
 const street = [value('BusinessStreetAddress'), value('BusinessAddressLine2')].filter(Boolean).join(', ');
 const address = [street, value('BusinessCity'), value('BusinessStateProvinceRegion'), value('BusinessPostalCode')];
 const businessName = value('ReservationBusinessName');
 const contactEmail = value('BusinessContactEmail');
 return businessName && contactEmail && address.every(Boolean)
  ? {businessName, contactEmail, businessAddress:address.join(', '), websiteUrl:value('MissingWebsite')}
  : null;
}

async function complianceJson(path: string, body?: object) {
 const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'Unable to prepare the studio policies.');
 return data;
}

type Phone={artist:{id:string;displayName:string};phoneNumber:{phoneNumber:string;complianceStatus:string}|null};
const contactFields = [
 ['BusinessContactFirstName', 'First name', 'given-name'],
 ['BusinessContactLastName', 'Last name', 'family-name'],
 ['BusinessContactEmail', 'Business email', 'email'],
 ['BusinessStreetAddress', 'Street address', 'address-line1'],
 ['BusinessAddressLine2', 'Suite or unit (optional)', 'address-line2'],
 ['BusinessCity', 'City', 'address-level2'],
 ['BusinessStateProvinceRegion', 'State', 'address-level1'],
 ['BusinessPostalCode', 'ZIP code', 'postal-code'],
] as const;
const reviewFields = [
 ['BusinessName','Legal business name'], ['BusinessWebsite','Business website'],
 ['BusinessContactPhone','Contact phone (+1…)'], ['NotificationEmail','Verification notification email'],
 ['BusinessRegistrationNumber','Business EIN'], ['PrivacyPolicyUrl','Privacy policy URL'], ['TermsAndConditionsUrl','SMS terms URL'],
] as const;
const fields = [...contactFields.filter(([key]) => key !== 'BusinessAddressLine2'), ...reviewFields];
export default function MessagingRegistration({artistId,managed=false,inOnboarding=false,fromWelcome=false,onBusyChange,onQueued}:{
 artistId?:string;managed?:boolean;inOnboarding?:boolean;fromWelcome?:boolean;onBusyChange?:(busy:boolean)=>void;onQueued?:()=>void;
}){
 const user=useSession();const [phones,setPhones]=useState<Phone[]>([]),[selected,setSelected]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(''),[status,setStatus]=useState('');
 useEffect(()=>{let cancelled=false;if(!user?.organization_id)return;setLoading(true);setError('');fetch('/api/twilio/status',{cache:'no-store'}).then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error||'Unable to load numbers.');return b;}).then(b=>{if(cancelled)return;setPhones(b.artists);setSelected(artistId||b.defaultArtistId||b.artists[0]?.artist.id||'');}).catch(e=>{if(!cancelled)setError(e.message);}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};},[user?.organization_id,artistId]);
 const [setupChecked,setSetupChecked]=useState(false);
 const [setupError,setSetupError]=useState('');
 const [setup,setSetup]=useState<{status:string;phone_number:string|null;artist_id:string}|null>(null);
 async function refreshSetup(reconcile=false){
  setSetupError('');
  try {
   const response=await fetch('/api/twilio/toll-free',{cache:'no-store'});
   if(!response.ok)throw Error('Unable to check studio texting setup.');
   let latest=await response.json();
   if(reconcile && latest?.phone_number && latest.status==='ACTION_REQUIRED'){
    const synced=await fetch('/api/twilio/toll-free',{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({action:'SYNC',organizationId:user?.organization_id,artistId:latest.artist_id}),
    });
    if(synced.ok){
     const updated=await fetch('/api/twilio/toll-free',{cache:'no-store'});
     if(updated.ok)latest=await updated.json();
    }
   }
   setSetup(latest);
   setSetupChecked(true);
  } catch {
   setSetupError('Unable to check studio texting setup.');
  }
 }
 useEffect(()=>{
  if(!managed||!user?.organization_id)return;
  void refreshSetup(true);
 },[managed,user?.organization_id]);
 useEffect(() => {
  if (!managed || !setup || !['QUEUED', 'PROCESSING', 'PENDING_REVIEW'].includes(setup.status)) return;
  const timer = window.setInterval(() => { if (!document.hidden) void refreshSetup().catch(() => {}); }, 15000);
  return () => window.clearInterval(timer);
 }, [managed, setup?.status, user?.organization_id]);
 const [copiedNumber, setCopiedNumber] = useState<string | null>(null);
 const [prefill, setPrefill] = useState<{ scope: string; draft: StudioSmsPrefill | null } | null>(null);
 const [prefillError, setPrefillError] = useState('');
 const detailsArtistId = setup?.status === 'NUMBER_ASSIGNED' ? setup.artist_id : selected;
 const scope = `${user?.organization_id}:${detailsArtistId}`;
 const [completeVerification, setCompleteVerification] = useState(false);
 const reviewingAssigned = setup?.status === 'NUMBER_ASSIGNED' && completeVerification;
 const [reviewScope, setReviewScope] = useState<string | null>(null);
 const reviewing = !managed || reviewingAssigned || reviewScope === scope;
 const [ownerFirstName, ...ownerLastNames] = user?.name.trim().split(/\s+/) ?? [];
 const ownerLastName = ownerLastNames.join(' ');
 const draft = prefill?.scope === scope ? prefill.draft : null;
 const [volumeChoice, setVolumeChoice] = useState<{scope:string;value:string}>();
 const [policyInput,setPolicyInput]=useState<ReturnType<typeof signupPolicyInput>>(null);
 const capturePolicyInput=useCallback((form: HTMLFormElement|null)=>{
  if(form && fromWelcome)setPolicyInput(signupPolicyInput(new FormData(form)));
 },[fromWelcome]);
 const policyPreview = policyInput && {
  ...policyInput,websiteUrl:policyInput.websiteUrl || draft?.fields.BusinessWebsite || '',
  effectiveDate:new Date().toISOString().slice(0,10),
 };
 const [policiesConfirmed,setPoliciesConfirmed]=useState(false);
 const selectedVolume = volumeChoice?.scope === scope ? volumeChoice.value : '';
 const autoVolume = selectedVolume === 'number-only' ? '' : selectedVolume;
 const [entityChoice, setEntityChoice] = useState<{scope:string;value:string}>();
 const entityType = entityChoice?.scope === scope ? entityChoice.value : (managed ? draft?.fields.BusinessType || '' : 'PRIVATE_PROFIT');
 const soleProprietor = entityType === 'SOLE_PROPRIETOR';
 const useHostedVerification = managed && Boolean(draft?.hostedVerificationAvailable && draft.optInFormUrl);

 useEffect(() => {
  if (!managed || !user?.organization_id || !detailsArtistId || !setupChecked || (setup && setup.status !== 'NUMBER_ASSIGNED')) return;
  const controller = new AbortController();
  setPrefillError('');
  fetch(`/api/twilio/toll-free?artistId=${encodeURIComponent(detailsArtistId)}`, {cache:'no-store', signal:controller.signal})
   .then(async response => {
    if (!response.ok) throw Error('Unable to load saved studio details.');
    const saved = await response.json();
    if (!controller.signal.aborted) setPrefill({scope, draft:saved});
   })
   .catch(() => {
    if (controller.signal.aborted) return;
    setPrefillError('Unable to load the studio’s saved details and opt-in form.');
    setPrefill({scope, draft:null});
   });
  return () => controller.abort();
 }, [managed, user?.organization_id, detailsArtistId, scope, setup?.status, setupChecked]);
 const phone=phones.find(row=>row.artist.id===selected);
 useEffect(()=>{setStatus(phone?.phoneNumber?.complianceStatus||'');},[selected,phone?.phoneNumber?.complianceStatus]);
 async function send(action:'SUBMIT'|'SYNC'|'QUEUE_SHARED',event?:FormEvent<HTMLFormElement>){
  event?.preventDefault();if(busy)return;setBusy(true);onBusyChange?.(true);setError('');setResult('');
  const form=event?new FormData(event.currentTarget):null;
  const ein = String(form?.get('BusinessRegistrationNumber') || '').trim();
  const details = form ? {
   ...Object.fromEntries(fields.map(([key]) => [key, String(form.get(key) || '').trim()])),
   NotificationEmail: action === 'QUEUE_SHARED'
    ? draft?.fields.NotificationEmail || String(form.get('BusinessContactEmail') || '').trim()
    : String(form.get('NotificationEmail') || '').trim(),
   BusinessStreetAddress: [form.get('BusinessStreetAddress'), form.get('BusinessAddressLine2')]
    .map(value => String(value || '').trim()).filter(Boolean).join(', '),
   BusinessRegistrationNumber: ein || undefined,
   BusinessCountry: 'US',
   BusinessRegistrationCountry: soleProprietor && !ein ? undefined : 'US',
   BusinessRegistrationAuthority: soleProprietor && !ein ? undefined : 'EIN',
   BusinessType: form.get('BusinessType'),
   ...(useHostedVerification ? hostedAppointmentMessaging(String(form.get('BusinessName') || '').trim()) : {
    UseCaseCategories: form.getAll('UseCaseCategories'),
    UseCaseSummary: form.get('UseCaseSummary'),
    ProductionMessageSample: form.get('ProductionMessageSample'),
   }),
   OptInImageUrls: useHostedVerification && draft?.optInFormUrl
    ? [draft.optInFormUrl]
    : String(form.get('OptInImageUrls') || '').split(/\n/).map(value => value.trim()).filter(Boolean),
   OptInType: 'WEB_FORM',
   MessageVolume: form.get('MessageVolume'),
  } : undefined;
  try{const r=await fetch('/api/twilio/toll-free',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({organizationId:user?.organization_id,artistId:selected,action,...(action==='QUEUE_SHARED'?{customerType:form?.get('customerType')}:{}),...(details?{details,confirmed:form?.get('confirmed')==='on'}:{})})});const b=await r.json();if(!r.ok)throw Error(b.error||'Unable to update verification.');if(action==='QUEUE_SHARED'){setCompleteVerification(false);setSetup(b.setup);onQueued?.();return;}setStatus(b.status);setResult(b.message);if(b.phoneNumber)setPhones(rows=>rows.map(row=>row.artist.id===selected?{...row,phoneNumber:{phoneNumber:b.phoneNumber,complianceStatus:row.phoneNumber?.complianceStatus||b.status}}:row));}catch(e){setError(e instanceof Error?e.message:'Unable to update verification.');}finally{setBusy(false);onBusyChange?.(false);}
 }
 async function reserveNumber(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (busy) return;
  const form = new FormData(event.currentTarget);
  if (!draft || !selectedVolume || form.get('reserveConfirmed')!=='on') {
   setError('Choose a texting option and confirm before requesting a number.');
   return;
  }
  const details = Object.fromEntries(contactFields
   .filter(([key]) => key !== 'BusinessAddressLine2')
   .map(([key]) => [key, String(form.get(key) || '').trim()]));
  details.BusinessStreetAddress = [details.BusinessStreetAddress, String(form.get('BusinessAddressLine2') || '').trim()].filter(Boolean).join(', ');
  details.BusinessName = String(form.get('ReservationBusinessName') || '').trim();
  details.BusinessType = String(form.get('BusinessType') || '');
  setBusy(true);
  setError('');
  try {
   const contactPhone = String(form.get('MissingPhone') || '').trim();
   const businessContactPhone = autoVolume && contactPhone ? normalizePhone(contactPhone) : undefined;
   if (autoVolume && !draft?.hostedVerificationAvailable) {
    const organizationId=user?.organization_id;
    if(!organizationId)throw Error('Sign in as the studio owner.');
    const input=signupPolicyInput(form);
    if(!input || !policyPreview || !policiesConfirmed || form.get('reserveConfirmed')!=='on')throw Error('Review and confirm both policies before submitting.');
    const reviewed={...input,websiteUrl:input.websiteUrl || draft?.fields.BusinessWebsite || '',effectiveDate:policyPreview.effectiveDate};
    if(JSON.stringify(reviewed)!==JSON.stringify(policyPreview))throw Error('Review the updated policies before submitting.');
    const profile={...reviewed,organizationId,hasWebsite:true,smsEnabled:true};
    const current=await complianceJson(`/api/compliance/documents?organizationId=${encodeURIComponent(organizationId)}`);
    const documents:PolicyDraft[]=current.documents||[];
    const matchesPreview=(doc:PolicyDraft)=>doc.content===(doc.type==='PRIVACY'
     ? generatePrivacyPolicy(reviewed):generateTerms(reviewed));
    const published=documents.filter(doc=>doc.status==='PUBLISHED');
    if(published.length && (published.length!==2 || !published.every(matchesPreview))) {
     throw Error('Review your existing policies in SMS Compliance Setup before continuing.');
    }
    if(!published.length){
     const drafts=documents.filter(doc=>doc.status==='DRAFT');
     if(drafts.some(doc=>!matchesPreview(doc)))throw Error('Review your existing policy drafts in SMS Compliance Setup before continuing.');
     const generated:PolicyDraft[]=drafts.length===2 ? drafts : (await complianceJson('/api/compliance/documents',profile)).documents;
     if(generated.length!==2 || !generated.every(matchesPreview))throw Error('The policies changed. Refresh and review them before submitting.');
     await complianceJson('/api/compliance/setup',profile);
     await complianceJson('/api/compliance/publish',{organizationId,acceptLegalPages:true,
      documents:generated.map(({id,type,content})=>({id,type,content}))});
    }
   }
   const response = await fetch('/api/twilio/toll-free', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'RESERVE_NUMBER', artistId:selected, details, confirmed:form.get('reserveConfirmed') === 'on', autoSubmitVolume:autoVolume || undefined,
     supplementalDetails: autoVolume ? {
      BusinessWebsite: form.get('MissingWebsite') || undefined,
      BusinessContactPhone: businessContactPhone,
      BusinessRegistrationNumber: form.get('MissingEin') || undefined,
     } : undefined}),
   });
   const data = await response.json();
   if (!response.ok || !data.setup) throw Error(data.error || 'Unable to request a toll-free number.');
   setSetup(data.setup);
  } catch (error) {
   setError(error instanceof Error ? error.message : 'Unable to request a toll-free number.');
  } finally {
   setBusy(false);
  }
 }
 if (managed && setup && !reviewingAssigned) {
  const { phone_number: studioNumber, status: setupStatus } = setup;
  const statusMessage = setupStatus === 'APPROVED'
   ? 'Approved for texting. Client SMS consent still applies.'
   : setupStatus === 'ACTION_REQUIRED'
    ? 'Setup needs review. Check the business and opt-in details with Maia support.'
    : setupStatus === 'PENDING_REVIEW'
     ? 'In Review with Twilio. Texting turns on after approval.'
     : setupStatus === 'NUMBER_ASSIGNED'
      ? 'Finish verification to submit your number to Twilio. Texting turns on after approval, usually 3–5 business days after submission.'
      : studioNumber ? 'Maia is preparing your verification request for Twilio.' : 'Maia is preparing your toll-free number.';
  const numberReady = Boolean(studioNumber) && ['NUMBER_ASSIGNED', 'PENDING_REVIEW', 'APPROVED'].includes(setupStatus);
  const displayNumber = studioNumber?.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
  return <section className="toll-free-registration studio-texting-summary">
   <header className="studio-texting-summary-heading">
    {numberReady && <span className="studio-texting-success" aria-hidden="true"><i /></span>}
    <h2>{setupStatus === 'APPROVED' ? 'Studio texting is ready' : numberReady ? 'Your toll-free number is assigned' : 'Studio texting setup'}</h2>
   </header>
   {studioNumber && <div className="studio-texting-number">
    <strong>{displayNumber}</strong>
    <button type="button" className="studio-texting-secondary" onClick={async () => {
     setError('');
     try {
      await navigator.clipboard.writeText(studioNumber);
      setCopiedNumber(studioNumber);
     } catch {
      setCopiedNumber(null);
      setError('Select and copy the number above.');
     }
    }}>{copiedNumber === studioNumber ? 'Copied' : 'Copy number'}</button>
   </div>}
   <p className="studio-texting-status" role="status">{statusMessage}</p>
   {setupStatus === 'NUMBER_ASSIGNED' && draft && (!draft.optInFormUrl || draft.needsVerificationWebsite || draft.needsVerificationPhone) && <ul className="studio-texting-missing">
    {!draft.optInFormUrl && <li>Publish your Privacy Policy and Terms and enable your hosted SMS opt-in.</li>}
    {draft.needsVerificationWebsite && <li>Add a public business website.</li>}
    {draft.needsVerificationPhone && <li>Add a business contact phone number.</li>}
   </ul>}
   <div className="studio-texting-actions">
   {setupStatus === 'NUMBER_ASSIGNED' && draft && !draft.optInFormUrl && <a className="texting-next studio-texting-policy-link"
    href={fromWelcome ? '/compliance?from=welcome-sms' : inOnboarding ? '/compliance?from=onboarding-sms' : '/compliance'}>
    Set up SMS policies and opt-in
   </a>}
   {setupStatus === 'NUMBER_ASSIGNED' && (!draft || draft.optInFormUrl) && <button type="button" onClick={() => {
    setSelected(setup.artist_id);
    setError('');
    setCompleteVerification(true);
   }} className="texting-next">Finish texting verification</button>}
   <button type="button" className="studio-texting-secondary" onClick={() => void refreshSetup(true)}>Refresh status</button>
   </div>
   {(setupError || error) && <p role="alert">{setupError || error}</p>}
  </section>;
 }
 if(managed&&!setupChecked)return setupError?<section><p role="alert">{setupError}</p><button type="button" onClick={()=>void refreshSetup()}>Try again</button></section>:<p role="status">Checking shared texting status…</p>;
 if(loading)return <p role="status">Loading messaging registration…</p>;
 if(!phone||(!phone.phoneNumber&&!managed))return <section><h2>Messaging registration</h2>{error&&<p role="alert">{error}</p>}<p>Get a toll-free number in Phone setup first.</p><a href="/settings/sms?tab=phone">Phone setup →</a></section>;
 if(!managed&&phone.phoneNumber&&!isUsTollFreeNumber(phone.phoneNumber.phoneNumber))return <CampaignRegistration embedded includeBusinessSetup={false} artistId={selected}/>;
 return <section className="toll-free-registration">
 <h2>{managed ? (reviewing ? 'Review messaging verification' : 'Confirm your business details') : 'Toll-free verification'}</h2>
 <p>{managed ? (reviewing ? 'Review the details Twilio needs to approve texting for your studio.' : 'Enter the contact and address for the business that will use this number.') : 'Verify this artist’s toll-free number with Twilio. Texting requires approval and client consent.'}</p>
 {(!managed || (phones.length > 1 && !reviewingAssigned)) && <label>{managed ? 'Provider used for opt-in evidence' : 'Artist'}
  <select value={selected} disabled={busy} onChange={event => {
   setSelected(event.target.value);
   setReviewScope(null);
   setResult('');
   setError('');
  }}>{phones.map(row => <option key={row.artist.id} value={row.artist.id}>{row.artist.displayName}</option>)}</select>
 </label>}
 {phone.phoneNumber && <><p><strong>{phone.phoneNumber.phoneNumber}</strong> · {status==='TOLL_FREE_PENDING'?'In Review':status.replaceAll('_',' ')}</p><button type="button" className="studio-texting-secondary" disabled={busy} onClick={() => void send('SYNC')}>{busy ? 'Checking…' : 'Sync toll-free status'}</button></>}
 {error && <p role="alert">{error}</p>}
 {result && <p role="status">{result}</p>}
 {status==='APPROVED'&&<p><a href="/settings/sms?tab=consent">Next: configure client SMS consent →</a></p>}
 {managed&&prefill?.scope!==scope&&<p role="status">Loading saved studio details…</p>}
 {managed&&reviewing&&prefill?.scope===scope&&!draft?.optInFormUrl&&<p><a href={fromWelcome ? "/compliance?from=welcome-sms" : inOnboarding?"/compliance?from=onboarding-sms":"/compliance"}>Review and publish your Privacy Policy and Terms</a> to prepare the hosted SMS opt-in form.</p>}
 {managed&&prefillError&&<p role="alert">{prefillError}</p>}
 {status!=='APPROVED'&&(!managed||(status!=='TOLL_FREE_PENDING'&&prefill?.scope===scope))&&<form key={scope} ref={capturePolicyInput} onChange={event=>{
  if(!fromWelcome)return;
  capturePolicyInput(event.currentTarget);
  if(event.target instanceof HTMLInputElement && event.target.name==='reserveConfirmed')return;
  setPoliciesConfirmed(false);
 }} onSubmit={event => {
  if (fromWelcome && !reviewing) {
   void reserveNumber(event);
   return;
  }
  if (!reviewing) {
   event.preventDefault();
   setReviewScope(scope);
   return;
  }
  void send(managed ? 'QUEUE_SHARED' : 'SUBMIT', event);
 }}>
 <fieldset className={managed ? 'texting-business-details' : undefined} hidden={managed && reviewing} disabled={busy}>
 <legend>{managed ? 'Business contact and address' : 'Confirm your business details'}</legend>
 <div className={managed ? 'texting-business-grid' : 'toll-free-fields'}>
 {fromWelcome && !reviewingAssigned && <label>Legal business name
  <input name="ReservationBusinessName" defaultValue={draft?.fields.BusinessName} required maxLength={500} autoComplete="organization" />
 </label>}
 {contactFields.map(([key, label, autoComplete]) => {
  const fallback = key === 'BusinessContactFirstName' ? ownerFirstName :
   key === 'BusinessContactLastName' ? ownerLastName :
   key === 'BusinessContactEmail' ? user?.email : undefined;
  return <label key={key} data-field={autoComplete}>{label}
   <input name={key} autoComplete={autoComplete}
    defaultValue={managed ? draft?.fields[key] || fallback : undefined}
    required={key !== 'BusinessAddressLine2'}
    type={key === 'BusinessContactEmail' ? 'email' : 'text'}
    maxLength={key === 'BusinessAddressLine2' ? 100 : 500} />
  </label>;
 })}
 <label data-field="entity">Entity type<select name="BusinessType" value={entityType} onChange={event => setEntityChoice({scope, value:event.target.value})} required>
  {managed && <option value="" disabled>Choose an entity type</option>}
  <option value="SOLE_PROPRIETOR">Sole proprietor without an EIN</option><option value="PRIVATE_PROFIT">Private business</option><option value="PUBLIC_PROFIT">Public company</option><option value="NON_PROFIT">Nonprofit</option><option value="GOVERNMENT">Government</option>
 </select></label>
 </div>
 {fromWelcome && !reviewing && draft && <label>
  Submit texting verification automatically
  <select name="autoSubmitVolume" required value={selectedVolume} onChange={event => setVolumeChoice({scope,value:event.target.value})}>
   <option value="" disabled>Choose an estimated monthly volume</option>
   <option value="number-only">Assign the number only</option>
   <option value="10">About 10 texts per month</option>
   <option value="100">About 100 texts per month</option>
   <option value="1000">About 1,000 texts per month</option>
   <option value="10000">About 10,000 texts per month</option>
   <option value="100000">About 100,000 texts per month</option>
  </select>
  <small>Choose an estimate to authorize Maia to submit your saved business details and hosted SMS opt-in form to Twilio for customer care and appointment updates.</small>
 </label>}
 {fromWelcome && !reviewing && draft && autoVolume && <>
  {draft.needsVerificationWebsite && <label>Business website<input type="url" name="MissingWebsite" defaultValue={draft.fields.BusinessWebsite} required /></label>}
  {draft.needsVerificationPhone && <label>Business contact phone
   <input type="tel" autoComplete="tel" name="MissingPhone" defaultValue={draft.fields.BusinessContactPhone} required
    onBlur={event => {
     const input = event.currentTarget;
     try { input.value = normalizePhone(input.value); } catch { /* Validate on submission. */ }
    }} />
  </label>}
  {entityType && !soleProprietor && !draft.hasSavedEin && <label>Business EIN<input name="MissingEin" inputMode="numeric" pattern="[0-9]{2}-?[0-9]{7}" required /></label>}
 </>}
 {fromWelcome && !reviewing && autoVolume && !draft?.hostedVerificationAvailable && <>
  {policyPreview ? <section aria-label="Review studio policies">
   <details><summary>Privacy Policy</summary>
    <LegalDocument title="Privacy Policy" effectiveDate={policyPreview.effectiveDate} content={generatePrivacyPolicy(policyPreview)}/>
   </details>
   <details><summary>Terms and Conditions</summary>
    <LegalDocument title="Terms and Conditions" effectiveDate={policyPreview.effectiveDate} content={generateTerms(policyPreview)}/>
   </details>
  </section> : <p>Enter your business details to preview the Privacy Policy and Terms.</p>}
  <p><a href="/compliance?from=welcome-sms">Manage existing studio policies</a></p>
 </>}
 {fromWelcome && !reviewing && selectedVolume && (!autoVolume || draft?.hostedVerificationAvailable || policyPreview) && <label>
  <input name="reserveConfirmed" type="checkbox" required checked={policiesConfirmed} onChange={event=>setPoliciesConfirmed(event.target.checked)}/>
  {autoVolume && !draft?.hostedVerificationAvailable
   ? 'I reviewed both policies and authorize Maia to publish them, set up hosted client SMS opt-in, request one toll-free number, and submit it to Twilio. Number rental charges apply.'
   : autoVolume ? 'I authorize Maia to request one toll-free number and submit it for verification using my published policies and hosted client opt-in. Number rental charges apply.'
   : 'I authorize Maia to assign one toll-free number to my studio. Number rental charges apply.'}
 </label>}
 {managed && !reviewing && <button className="texting-next" type="submit" disabled={fromWelcome && (!draft || !selectedVolume || Boolean(autoVolume && !draft.hostedVerificationAvailable && !policyPreview))}>{busy ? 'Working…' : fromWelcome && autoVolume ? 'Request number and submit verification' : 'Continue'}</button>}
 </fieldset>
 <fieldset hidden={!reviewing} disabled={busy || !reviewing}>
 <legend>Messaging verification</legend>
 <p>{useHostedVerification ? 'Maia will use your hosted SMS opt-in and published policies for appointment updates and customer care.' : 'Review the business details and provide a public link that shows how clients opt in to texts.'}</p>
 {managed && draft?.optInFormUrl && <p><a href={draft.optInFormUrl} target="_blank" rel="noreferrer">Review the public SMS opt-in form ↗</a></p>}
 <div className="toll-free-fields">
  {reviewFields.map(([key,label]) => {
   if (managed && key === 'NotificationEmail') return null;
   if (key === 'BusinessRegistrationNumber' && (soleProprietor || (managed && draft?.hasSavedEin))) return null;
   const saved = managed ? draft?.fields[key] : undefined;
   if (saved) return <input key={key} type="hidden" name={key} value={saved} />;
   return <label key={key}>{label}<input name={key} required
    type={key.endsWith('Email') ? 'email' : key.includes('Url') || key === 'BusinessWebsite' ? 'url' : 'text'}
    maxLength={key.includes('Url') || key === 'BusinessWebsite' ? 2048 : 500} /></label>;
  })}
 </div>
 {managed && (draft?.customerType ? <input type="hidden" name="customerType" value={draft.customerType}/> :
  <label>Legal business ownership<select name="customerType" required defaultValue="">
   <option value="">Choose business ownership</option><option value="STUDIO">Studio legal business</option><option value="INDEPENDENT_BUSINESS">Independent business</option>
  </select></label>)}
 {!useHostedVerification && <>
  <p>Message types</p>
  <label><input type="checkbox" name="UseCaseCategories" value="CUSTOMER_CARE" defaultChecked/> Customer conversations</label>
  <label><input type="checkbox" name="UseCaseCategories" value="ACCOUNT_NOTIFICATIONS" defaultChecked/> Appointment and invoice notifications</label>
  <label>How you use messaging<textarea name="UseCaseSummary" required minLength={40} maxLength={4096}/></label>
  <label>Actual sample message, including business name and opt-out instructions<textarea name="ProductionMessageSample" required minLength={20} maxLength={1024}/></label>
  <label>Public opt-in URLs (one per line)<textarea name="OptInImageUrls" required/></label>
 </>}
 <label>Estimated monthly message volume<select name="MessageVolume"><option value="100">100</option><option value="1000">1,000</option><option value="10000">10,000</option><option value="100000">100,000</option></select></label>
 <label><input type="checkbox" name="confirmed" required/> I confirm the business details and SMS opt-in are accurate and authorize Maia to submit verification to Twilio.</label>
 {managed && !reviewingAssigned && <p>Maia may create a Twilio subaccount and assign a toll-free number for this studio. Number rental and messaging charges apply.</p>}
 <div className="studio-texting-actions">
 {managed && <button type="button" className="studio-texting-secondary" onClick={() => {setCompleteVerification(false);setReviewScope(null);setError('');}}>Back</button>}
 <button type="submit" className="texting-next" disabled={managed&&!draft?.optInFormUrl}>{busy?'Submitting…':managed?'Set up shared studio texting':'Submit toll-free verification'}</button></div></fieldset></form>}
 </section>;
}
