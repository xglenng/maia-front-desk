'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {useSession} from './session-gate';
import ReplyModal from './reply-modal';
import BookableHoursFields,{WeeklyBookableHoursFields,type BookableHours} from './bookable-hours-fields';
import {calendarHoursSchema} from '@/packages/studio/native-calendar-policy';
import './native-calendar.css';
import './bookable-hours-dialog.css';
type HoursEditorProps = { artistId: string; artistName: string; onSaved: (manual?: boolean) => void };

export default function BookableHoursDialog(props: HoursEditorProps & { onClose: () => void }) {
 return <BookableHoursEditor {...props}/>;
}

export function BookableHoursEditor({artistId,artistName,onClose,onSaved,onDirty,onSaving}:HoursEditorProps & {
 onClose?: () => void;
 onDirty?: (dirty: boolean) => void;
 onSaving?: (busy: boolean) => void;
}){
 const inline = !onClose;
 const user=useSession();
 const [hours,setHours]=useState<BookableHours>([]),[timezone,setTimezone]=useState(''),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[ready,setReady]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let current=true;setLoading(true);setReady(false);setError('');
  fetch(`/api/calendar?artistId=${encodeURIComponent(artistId)}&date=${new Date().toISOString().slice(0,10)}`,{cache:'no-store'}).then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error||'Unable to load bookable hours.');if(!body.provider?.native)throw Error('Switch this provider to Maia scheduling before editing bookable hours.');const parsed=calendarHoursSchema.safeParse(body.hours);if(!parsed.success)throw Error('Unable to read the saved hours. Please contact support.');if(current){setHours(parsed.data);setTimezone(body.timezone);setReady(true);}}).catch(reason=>{if(current)setError(reason instanceof Error?reason.message:'Unable to load bookable hours.');}).finally(()=>{if(current)setLoading(false);});
  return()=>{current=false;};
 },[artistId,retry]);
 async function save(event:FormEvent){event.preventDefault();if(!user||!ready||saving)return;setError('');
  if(!calendarHoursSchema.safeParse(hours).success){setError('Check bookable hours. End must follow start and periods must not overlap.');return;}
  const manual = Boolean((event.nativeEvent as SubmitEvent).submitter);
  setSaving(true);onSaving?.(true);try{const response=await fetch('/api/calendar',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({organizationId:user.organization_id,artistId,hours})});const body=await response.json();if(!response.ok)throw Error(body.error||'Unable to save bookable hours.');onSaved(manual);}catch(reason){setError(reason instanceof Error?reason.message:'Unable to save bookable hours.');}finally{setSaving(false);onSaving?.(false);}
 }
 const form = <form id={inline ? 'guided-bookable-hours' : undefined} className={inline ? 'weekly-hours' : undefined}
  onSubmit={save} noValidate={inline}>
  {inline ? <header><h2>Weekly schedule</h2>{timezone && <span>{timezone}</span>}</header> : <p>{artistName}{timezone?` · ${timezone}`:''}</p>}
  {loading ? <p role="status">Loading bookable hours…</p> : ready ? (
   inline ? <WeeklyBookableHoursFields hours={hours} onChange={update => { onDirty?.(true); setHours(update); }} busy={saving}/> :
    <BookableHoursFields hours={hours} onChange={setHours} busy={saving}/>
  ) : <button type="button" onClick={()=>setRetry(value=>value+1)}>Try again</button>}
  {error&&<p role="alert" className="native-error">{error}</p>}
  <footer>{onClose && <button type="button" disabled={saving} onClick={onClose}>Cancel</button>}
   <button type="submit" className={inline ? 'scheduling-secondary' : 'native-primary'} disabled={loading||saving||!ready}>{saving?'Saving…':'Save hours'}</button>
  </footer>
 </form>;
 return onClose ? <ReplyModal title="Repeating bookable hours" busy={saving} onClose={onClose} className="native-dialog bookable-hours-modal">{form}</ReplyModal> : form;
}
