'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {useSession} from '@/components/session-gate';
import CampaignRegistration from './campaign-registration';
import {isUsTollFreeNumber} from '@/packages/integrations/phone-number-type';
type StudioSmsPrefill = {
  fields: Partial<Record<string, string>>;
  customerType: 'STUDIO' | 'INDEPENDENT_BUSINESS' | null;
  hasSavedEin: boolean;
  optInFormUrl: string | null;
  optInDisclosure: string | null;
};
type Phone={artist:{id:string;displayName:string};phoneNumber:{phoneNumber:string;complianceStatus:string}|null};
const fields=[['BusinessName','Legal business name'],['BusinessWebsite','Business website'],['BusinessStreetAddress','Business street address'],['BusinessCity','City'],['BusinessStateProvinceRegion','State'],['BusinessPostalCode','ZIP code'],['BusinessContactFirstName','Contact first name'],['BusinessContactLastName','Contact last name'],['BusinessContactEmail','Contact email'],['BusinessContactPhone','Contact phone (+1…)'],['NotificationEmail','Verification notification email'],['BusinessRegistrationNumber','Business EIN'],['PrivacyPolicyUrl','Privacy policy URL'],['TermsAndConditionsUrl','SMS terms URL']] as const;
export default function MessagingRegistration({artistId,managed=false,inOnboarding=false,onBusyChange,onQueued}:{
 artistId?:string;managed?:boolean;inOnboarding?:boolean;onBusyChange?:(busy:boolean)=>void;onQueued?:()=>void;
}){
 const user=useSession();const [phones,setPhones]=useState<Phone[]>([]),[selected,setSelected]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(''),[status,setStatus]=useState('');
 useEffect(()=>{let cancelled=false;if(!user?.organization_id)return;setLoading(true);setError('');fetch('/api/twilio/status',{cache:'no-store'}).then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error||'Unable to load numbers.');return b;}).then(b=>{if(cancelled)return;setPhones(b.artists);setSelected(artistId||b.defaultArtistId||b.artists[0]?.artist.id||'');}).catch(e=>{if(!cancelled)setError(e.message);}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};},[user?.organization_id,artistId]);
 const [setupChecked,setSetupChecked]=useState(false);
 const [setupError,setSetupError]=useState('');
 const [setup,setSetup]=useState<{status:string;phone_number:string|null}|null>(null);
 async function refreshSetup(){
  setSetupError('');
  try {
   const response=await fetch('/api/twilio/toll-free',{cache:'no-store'});
   if(!response.ok)throw Error('Unable to check studio texting setup.');
   setSetup(await response.json());
   setSetupChecked(true);
  } catch {
   setSetupError('Unable to check studio texting setup.');
  }
 }
 useEffect(()=>{
  if(!managed||!user?.organization_id)return;
  void refreshSetup();
 },[managed,user?.organization_id]);
 const [prefill, setPrefill] = useState<{ scope: string; draft: StudioSmsPrefill | null } | null>(null);
 const [prefillError, setPrefillError] = useState('');
 const scope = `${user?.organization_id}:${selected}`;
 const draft = prefill?.scope === scope ? prefill.draft : null;
 useEffect(() => {
  if (!managed || !user?.organization_id || !selected || !setupChecked || setup) return;
  const controller = new AbortController();
  setPrefillError('');
  fetch(`/api/twilio/toll-free?artistId=${encodeURIComponent(selected)}`, {cache:'no-store', signal:controller.signal})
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
 }, [managed, user?.organization_id, selected, scope, setup, setupChecked]);
 const phone=phones.find(row=>row.artist.id===selected);
 useEffect(()=>{setStatus(phone?.phoneNumber?.complianceStatus||'');},[selected,phone?.phoneNumber?.complianceStatus]);
 async function send(action:'SUBMIT'|'SYNC'|'QUEUE_SHARED',event?:FormEvent<HTMLFormElement>){
  event?.preventDefault();if(busy)return;setBusy(true);onBusyChange?.(true);setError('');setResult('');
  const form=event?new FormData(event.currentTarget):null;
  const ein = String(form?.get('BusinessRegistrationNumber') || '').trim();
  const details=form?{...Object.fromEntries(fields.map(([key])=>[key,String(form.get(key)||'').trim()])),BusinessRegistrationNumber: action==='QUEUE_SHARED'&&draft?.hasSavedEin&&!ein ? undefined : ein,BusinessCountry:'US',BusinessRegistrationCountry:'US',BusinessRegistrationAuthority:'EIN',BusinessType:form.get('BusinessType'),UseCaseCategories:form.getAll('UseCaseCategories'),UseCaseSummary:form.get('UseCaseSummary'),ProductionMessageSample:form.get('ProductionMessageSample'),OptInImageUrls:String(form.get('OptInImageUrls')||'').split(/\n/).map(x=>x.trim()).filter(Boolean),OptInType:'WEB_FORM',MessageVolume:form.get('MessageVolume')}:undefined;
  try{const r=await fetch('/api/twilio/toll-free',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({organizationId:user?.organization_id,artistId:selected,action,...(action==='QUEUE_SHARED'?{customerType:form?.get('customerType')}:{}),...(details?{details,confirmed:form?.get('confirmed')==='on'}:{})})});const b=await r.json();if(!r.ok)throw Error(b.error||'Unable to update verification.');if(action==='QUEUE_SHARED'){setSetup({status:b.status,phone_number:null});setResult(b.message);onQueued?.();return;}setStatus(b.status);setResult(b.message);if(b.phoneNumber)setPhones(rows=>rows.map(row=>row.artist.id===selected?{...row,phoneNumber:{phoneNumber:b.phoneNumber,complianceStatus:row.phoneNumber?.complianceStatus||b.status}}:row));}catch(e){setError(e instanceof Error?e.message:'Unable to update verification.');}finally{setBusy(false);onBusyChange?.(false);}
 }
 if(managed&&setup)return <section className="toll-free-registration">
  <h2>Shared texting status</h2>
  {setup.phone_number&&<p>Studio number: {setup.phone_number}</p>}
  <p role="status">{setup.status==='APPROVED'?'Approved for texting. Client SMS consent still applies.':setup.status==='ACTION_REQUIRED'?'Setup needs review. Check the business and opt-in details with Maia support.':setup.status==='PENDING_REVIEW'?'Twilio is reviewing your number. Texting is off until approval.':'Maia is preparing your toll-free number and verification.'}</p>
  <button type="button" onClick={()=>void refreshSetup()}>Refresh status</button>
  {(setupError||error)&&<p role="alert">{setupError||error}</p>}
 </section>;
 if(managed&&!setupChecked)return setupError?<section><p role="alert">{setupError}</p><button type="button" onClick={()=>void refreshSetup()}>Try again</button></section>:<p role="status">Checking shared texting status…</p>;
 if(loading)return <p role="status">Loading messaging registration…</p>;
 if(!phone||(!phone.phoneNumber&&!managed))return <section><h2>Messaging registration</h2>{error&&<p role="alert">{error}</p>}<p>Get a toll-free number in Phone setup first.</p><a href="/settings/sms?tab=phone">Phone setup →</a></section>;
 if(!managed&&phone.phoneNumber&&!isUsTollFreeNumber(phone.phoneNumber.phoneNumber))return <CampaignRegistration embedded includeBusinessSetup={false} artistId={selected}/>;
 return <section className="toll-free-registration"><h2>{managed?'Review business and SMS opt-in details':'Toll-free verification'}</h2><p>{managed?'Maia prepares one shared number for your studio. Texting starts after Twilio approval and still requires client consent.':'Verify this artist’s toll-free number with Twilio. Texting requires approval and client consent.'}</p><label>{managed?'Provider used for opt-in evidence':'Artist'}<select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setResult('');setError('');}}>{phones.map(row=><option key={row.artist.id} value={row.artist.id}>{row.artist.displayName}</option>)}</select></label>{phone.phoneNumber?<><p><strong>{phone.phoneNumber.phoneNumber}</strong> · {status.replaceAll('_',' ')}</p><button disabled={busy} onClick={()=>void send('SYNC')}>{busy?'Checking…':'Sync toll-free status'}</button></>:<p>After you confirm, Maia will set up your studio’s Twilio account if needed, request one toll-free number, and submit it for review in the background. Number rental and messaging charges apply.</p>}{error&&<p role="alert">{error}</p>}{result&&<p role="status">{result}</p>}
 {status==='APPROVED'&&<p><a href="/settings/sms?tab=consent">Next: configure client SMS consent →</a></p>}
 {managed&&prefill?.scope!==scope&&<p role="status">Loading saved studio details…</p>}
 {managed&&prefill?.scope===scope&&!draft?.optInFormUrl&&<p><a href={inOnboarding?"/compliance?from=onboarding-sms":"/compliance"}>Review and publish your Privacy Policy and Terms</a> to prepare the hosted SMS opt-in form.</p>}
 {managed&&prefillError&&<p role="alert">{prefillError}</p>}
 {status!=='APPROVED'&&(!managed||(status!=='TOLL_FREE_PENDING'&&prefill?.scope===scope))&&<form key={scope} onSubmit={e=>void send(managed?'QUEUE_SHARED':'SUBMIT',e)}><fieldset disabled={busy}><legend>Business and opt-in details</legend><p>{managed?'Review the saved details and fill in any missing information.':'Use the legal name from Business setup and the studio’s actual details.'} Supply publicly accessible screenshots of the complete, unchecked web-form consent flow.</p>{managed&&draft?.optInFormUrl&&<div><a href={draft.optInFormUrl} target="_blank" rel="noreferrer">Review the public SMS opt-in form ↗</a><p>{draft.optInDisclosure}</p></div>}{managed&&draft?.hasSavedEin&&<p>Maia will use the saved EIN unless you enter a replacement.</p>}<div className="toll-free-fields">{fields.map(([key,label])=><label key={key}>{label}<input name={key} defaultValue={managed?draft?.fields[key]:undefined} required={key!=='BusinessRegistrationNumber'||!managed||!draft?.hasSavedEin} type={key.endsWith('Email')?'email':key.includes('Url')||key==='BusinessWebsite'?'url':'text'} maxLength={key.includes('Url')||key==='BusinessWebsite'?2048:500}/></label>)}</div>{managed&&<label>Legal business ownership<select name="customerType" defaultValue={draft?.customerType??''} required><option value="">Choose business ownership</option><option value="STUDIO">Studio legal business</option><option value="INDEPENDENT_BUSINESS">Independent business</option></select></label>}<label>Business type<select name="BusinessType"><option value="PRIVATE_PROFIT">Private business</option><option value="PUBLIC_PROFIT">Public company</option><option value="NON_PROFIT">Nonprofit</option><option value="GOVERNMENT">Government</option></select></label><p>Message types</p><label><input type="checkbox" name="UseCaseCategories" value="CUSTOMER_CARE" defaultChecked/> Customer conversations</label><label><input type="checkbox" name="UseCaseCategories" value="ACCOUNT_NOTIFICATIONS" defaultChecked/> Appointment and invoice notifications</label><label>How you use messaging<textarea name="UseCaseSummary" required minLength={40} maxLength={4096}/></label><label>Actual sample message, including business name and opt-out instructions<textarea name="ProductionMessageSample" required minLength={20} maxLength={1024}/></label><label>Public opt-in screenshot URLs (one per line)<textarea name="OptInImageUrls" required/></label><label>Estimated monthly message volume<select name="MessageVolume"><option value="100">100</option><option value="1000">1,000</option><option value="10000">10,000</option><option value="100000">100,000</option></select></label><label><input type="checkbox" name="confirmed" required/> I confirm these business details and consent screenshots are accurate and authorize {managed?'Maia to create a Twilio subaccount if needed, request one shared toll-free number for this studio, and submit verification.':'submission to Twilio.'}</label><button type="submit" disabled={managed&&!draft?.optInFormUrl}>{busy?'Submitting…':managed?'Set up shared studio texting':'Submit toll-free verification'}</button></fieldset></form>}
 </section>;
}
