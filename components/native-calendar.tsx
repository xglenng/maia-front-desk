'use client';
import { CSSProperties,FormEvent,useEffect,useRef,useState } from 'react';
import { useSession } from './session-gate';
import {artistServicesHref} from '@/packages/studio/artist-selection';
import { artistColor } from '@/packages/studio/artist-colors';
import { addCalendarDate,calendarDate,calendarHoursSchema,nativeDeposit } from '@/packages/studio/native-calendar-policy';
import { localDateString } from '@/packages/booking/src/time';
import { calendarNowMarker,calendarMinute } from '@/packages/studio/calendar-layout';
import { WALK_IN_HELPER_TEXT } from '@/packages/studio/walk-in-utils';
import BookableHoursFields from './bookable-hours-fields';
import AppointmentSelection from './appointment-selection';
import './native-calendar.css';
type Appointment={id:string;startsAt:string;endsAt:string;client:string;lastName:string|null;service:string|null;status:string;holdExpiresAt:string|null;scheduleRevision:number;depositStatus:string;isWalkIn?:boolean};
type Service={id:string;name:string;durationMinutes:number;basePriceCents:number|null;depositType:string;depositAmountCents:number|null;depositPercent:number|null};
type Hours={dayOfWeek:number;startMinute:number;endMinute:number};
type Data={timeOff:Array<{id:string;startsAt:string;endsAt:string;label:string}>;appointments:Appointment[];services:Service[];clients:Array<{id:string;firstName:string;lastName:string|null;phone?:string|null;email?:string|null}>;hours:Hours[];timezone:string;provider:{native:boolean;label:string}};
function weekStart(date:string){const day=new Date(date+'T12:00:00Z').getUTCDay();return addCalendarDate(date,-(day===0?6:day-1));}
function clock(value:number){return `${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;}
function displayDate(date:string){return new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});}
export default function NativeCalendar({artistId,artistName,color,supervised,timezone,artists,onArtistChange}:{artists?:Array<{id:string;displayName:string}>;onArtistChange?:(id:string)=>void;artistId:string;artistName:string;color:string|null;supervised:boolean;timezone:string}){
 const user=useSession();
 const availabilityMenu=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  const dismiss=(event:PointerEvent)=>{if(event.target instanceof Node&&!availabilityMenu.current?.contains(event.target)&&availabilityMenu.current)availabilityMenu.current.open=false;};
  document.addEventListener('pointerdown',dismiss);
  return()=>document.removeEventListener('pointerdown',dismiss);
 },[]);
 function closeAvailability(){if(availabilityMenu.current)availabilityMenu.current.open=false;}
 function openHours(){closeAvailability();setHours(data?.hours.map(({dayOfWeek,startMinute,endMinute})=>({dayOfWeek,startMinute,endMinute}))||[]);setError('');setPanel('HOURS');}

 const currentTimeLine=useRef<HTMLDivElement>(null),scrolledCalendar=useRef<string|null>(null);
 const [now,setNow]=useState<Date|null>(null);
 useEffect(()=>{const refresh=()=>setNow(new Date());refresh();const timer=window.setInterval(refresh,30_000);window.addEventListener('focus',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);};},[]);
 const [date,setDate]=useState(()=>{const saved=typeof window!=='undefined'?new URLSearchParams(window.location.search).get('calendarDate'):null;return saved&&calendarDate(saved)?saved:localDateString(new Date(),timezone);});
 const [view,setView]=useState<'DAY'|'WEEK'|'LIST'>(()=>{const saved=typeof window!=='undefined'?new URLSearchParams(window.location.search).get('calendarMode'):null;return saved==='DAY'||saved==='LIST'?saved:'WEEK';});
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
 const [panel,setPanel]=useState<'BOOK'|'HOURS'|'MOVE'|'OFF'|null>(null),[hours,setHours]=useState<Hours[]>([]);
 const [serviceId,setServiceId]=useState(''),[clientId,setClientId]=useState(''),[clientName,setClientName]=useState(''),[clientPhone,setClientPhone]=useState(''),[extraMinutes,setExtraMinutes]=useState(0),[duration,setDuration]=useState(60),[price,setPrice]=useState(''),[localStart,setLocalStart]=useState(date+'T09:00');
 const [plannedItemIds,setPlannedItemIds]=useState<string[]>([]),[itemsError,setItemsError]=useState(''),[items,setItems]=useState<Array<{id:string;name:string;priceCents:number|null}>>([]);
 useEffect(()=>{let current=true;setItems([]);setItemsError('');fetch(`/api/items?artistId=${artistId}`).then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||'Unable to load items.');if(current)setItems(body.items.filter((item:{active:boolean})=>item.active));}).catch(()=>{if(current)setItemsError('Unable to load merchandise. Refresh the calendar to try again.');});return()=>{current=false;};},[artistId]);
 const [moving,setMoving]=useState<Appointment|null>(null);
 const [isWalkIn,setIsWalkIn]=useState(false);
 const requestId=useRef(''),dialog=useRef<HTMLDialogElement>(null);
 const [retryCount,setRetryCount]=useState(0);
 const from=weekStart(date),dates=Array.from({length:7},(_,i)=>addCalendarDate(from,i));
 useEffect(()=>{let active=true;setLoading(true);setError('');fetch(`/api/calendar?artistId=${artistId}&date=${from}`,{cache:'no-store'}).then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error);if(active)setData(body);}).catch(error=>{if(active)setError(error instanceof Error?error.message:'Couldn\'t load the calendar. ');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[artistId,from,revision,retryCount]);
 useEffect(()=>{if(panel&&!dialog.current?.open)dialog.current?.showModal();},[panel]);
 useEffect(()=>{const url=new URL(window.location.href);url.searchParams.set('calendarDate',date);url.searchParams.set('calendarMode',view);window.history.replaceState(null,'',url.pathname+url.search);},[date,view]);
 const canWrite=Boolean(user&&(user.role==='OWNER'||!supervised));
 const canEdit=canWrite&&data?.provider.native;
 function selectService(id:string){setServiceId(id);const service=data?.services.find(row=>row.id===id);if(service){setDuration(service.durationMinutes||60);setPrice(service.basePriceCents==null?'':(service.basePriceCents/100).toFixed(2));}}
 function openBooking(day=date,time='09:00'){
  setError('');requestId.current=crypto.randomUUID();setLocalStart(`${day}T${time}`);setExtraMinutes(0);setPlannedItemIds([]);setClientId('');setClientName('');setClientPhone('');setIsWalkIn(false);selectService('');setPanel('BOOK');
 }
 function openWalkInBooking(){
  const zone=data?.timezone||timezone;
  const nextStart=new Date(Date.now()+5*60_000);
  const nextDay=localDateString(nextStart,zone);
  const start=date>nextDay?`${date}T09:00`:`${nextDay}T${clock(calendarMinute(nextStart.toISOString(),zone))}`;
  setError('');requestId.current=crypto.randomUUID();setLocalStart(start);setExtraMinutes(0);setPlannedItemIds([]);setClientId('');setClientName('');setClientPhone('');setIsWalkIn(true);selectService('');setPanel('BOOK');
 }

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!data)return;setBusy(true);setError('');setNotice('');
  try{
   const form=new FormData(event.currentTarget),isHours=panel==='HOURS';
   if(isHours&&!calendarHoursSchema.safeParse(hours).success)throw new Error('Check bookable hours. End must follow start and periods must not overlap.');
   const isMove=panel==='MOVE',isOff=panel==='OFF';
   if(panel==='BOOK'){
    if(!serviceId)throw new Error('Select a service.');
    if(!isWalkIn&&!clientId)throw new Error('Select a customer or enable Walk-in mode.');
    if(!isWalkIn&&clientId==='NEW'&&clientName.trim().length<2)throw new Error('Enter a customer name.');
   }
   const cents=Math.round(Number(price)*100);if(!isHours&&!isMove&&!isOff){
    if(!price.trim())throw new Error('Enter a price.');
    if(!Number.isFinite(cents)||cents<0)throw new Error('Enter a valid price.');
   }
   const response=await fetch('/api/calendar',{method:isHours?'PUT':isMove?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(isOff?{action:'TIME_OFF',organizationId:user?.organization_id,artistId,id:requestId.current,localStart,localEnd:form.get('localEnd'),label:form.get('label')}:isHours?{organizationId:user?.organization_id,artistId,hours}:isMove?{organizationId:user?.organization_id,artistId,appointmentId:moving?.id,expectedRevision:moving?.scheduleRevision,localStart}:{organizationId:user?.organization_id,artistId,requestId:requestId.current,plannedItemIds,serviceId,localStart,durationMinutes:duration+extraMinutes,priceCents:cents,isWalkIn,...(isWalkIn?{}:clientId==='NEW'?{newClient:{firstName:clientName,...(clientPhone?{phone:clientPhone}:{})}}:{clientId})})});
   const body=await response.json();if(!response.ok)throw new Error(body.error);
   setNotice((isOff?'Time off saved.':isMove?'Appointment rescheduled. No message was sent.':isHours?'Bookable hours saved. Existing appointments are unchanged.':body.appointment.status==='PAYMENT_PENDING'?'Appointment saved as payment pending. The slot is not reserved until payment is confirmed. No deposit link was sent.':`Appointment confirmed. ${body.confirmation?.status==='QUEUED'?'Confirmation text queued.':body.confirmation?.status==='SENDING'?'Confirmation text is being sent.':body.confirmation?.status==='SUBMITTED'?'Confirmation text was submitted to the provider; delivery is not confirmed.':`Confirmation text could not be queued: ${body.confirmation?.reason || 'Check SMS setup.'}`}`)+(body.automationWarning?` ${body.automationWarning}`:''));
   setPanel(null);setRevision(value=>value+1);
  }catch(error){setError(error instanceof Error?error.message:'Unable to save.');}finally{setBusy(false);}
 }
 const selectedService=data?.services.find(row=>row.id===serviceId);
 let deposit:number|null=null;try{if(selectedService&&price!=='')deposit=nativeDeposit(selectedService,Math.round(Number(price)*100));}catch{}
 const all=data?.appointments.filter(row=>row.status!=='CANCELLED')||[];
 function daily(day:string){return all.filter(row=>localDateString(new Date(row.startsAt),data?.timezone||timezone)===day);}
 const visibleDays=view==='WEEK'?dates:[date];
 const firstHour=Math.max(0,Math.min(9,...all.map(row=>Math.floor(calendarMinute(row.startsAt,data?.timezone||timezone)/60))));
 const lastHour=Math.min(24,Math.max(18,...all.map(row=>Math.ceil((calendarMinute(row.startsAt,data?.timezone||timezone)+(new Date(row.endsAt).getTime()-new Date(row.startsAt).getTime())/60000)/60))));
 const nowMarker=now?calendarNowMarker(now,data?.timezone||timezone,visibleDays,firstHour,lastHour):null;
 // Scroll once per opened artist/date/view, never on clock ticks or background refreshes.
 const scrollKey=`${artistId}:${date}:${view}`;
 const markerDay=nowMarker?.day;
 useEffect(()=>{
  if(scrolledCalendar.current!==scrollKey)scrolledCalendar.current=null;
  if(loading||!data||view==='LIST'||!markerDay||scrolledCalendar.current===scrollKey)return;
  const frame=window.requestAnimationFrame(()=>{
   if(!currentTimeLine.current)return;
   currentTimeLine.current.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
   scrolledCalendar.current=scrollKey;
  });
  return()=>window.cancelAnimationFrame(frame);
 },[scrollKey,loading,data,view,markerDay]);
 const gridHours=Array.from({length:lastHour-firstHour},(_,i)=>firstHour+i);
 function openMove(row:Appointment){setMoving(row);const zone=data?.timezone||timezone;setLocalStart(localDateString(new Date(row.startsAt),zone)+'T'+clock(calendarMinute(row.startsAt,zone)));setError('');setPanel('MOVE');}
 function timeLabel(value:string){return new Date(value).toLocaleTimeString('en-US',{timeZone:data?.timezone||timezone,hour:'numeric',minute:'2-digit'});}
 return <section className="native-calendar" style={{'--artist-color':artistColor(artistId,color)} as CSSProperties}>
  <header className="native-compact-toolbar">
   <h1 className="native-calendar-title">Calendar</h1>
   <div className="native-period"><button aria-label="Previous period" onClick={()=>setDate(addCalendarDate(date,view==='DAY'?-1:-7))}>‹</button><label className="native-date"><span className="native-sr-only">Calendar date</span><input type="date" value={date} onChange={event=>{if(event.target.value)setDate(event.target.value);}}/></label><button aria-label="Next period" onClick={()=>setDate(addCalendarDate(date,view==='DAY'?1:7))}>›</button><button onClick={()=>setDate(localDateString(new Date(),timezone))}>Today</button></div>
   <label><span className="native-sr-only">Calendar view</span><select value={view} onChange={event=>setView(event.target.value as 'DAY'|'WEEK'|'LIST')}><option value="DAY">Day</option><option value="WEEK">Week</option><option value="LIST">List</option></select></label>
   {artists?.length&&onArtistChange?<label><span className="native-sr-only">Calendar artist</span><select value={artistId} onChange={event=>onArtistChange(event.target.value)}>{artists.map(artist=><option key={artist.id} value={artist.id}>{artist.displayName}</option>)}</select></label>:<span className="native-calendar-artist">{artistName}</span>}
   <details ref={availabilityMenu} className="native-calendar-settings" onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();closeAvailability();availabilityMenu.current?.querySelector('summary')?.focus();}}} onBlur={event=>{if(event.relatedTarget instanceof Node&&!event.currentTarget.contains(event.relatedTarget))closeAvailability();}}><summary>Availability</summary><div><button type="button" disabled={!canEdit||loading} onClick={openHours}>Bookable hours</button><button type="button" disabled={!canEdit||loading} onClick={()=>{closeAvailability();requestId.current=crypto.randomUUID();setLocalStart(date+'T09:00');setError('');setPanel('OFF');}}>Time off</button></div></details>
   <div className="native-actions"><button type="button" className="native-primary" disabled={!canEdit||loading||!data?.services.length||!data?.hours.length} onClick={()=>openBooking()}>+ Appointment</button><button type="button" disabled={!canEdit||loading||!data?.services.length||!data?.hours.length} onClick={()=>openWalkInBooking()}>Walk-in</button></div>
  </header>
  <p className="native-calendar-context">{view==='DAY'?displayDate(date):`${displayDate(from)} – ${displayDate(dates[6])}`} · {data?.timezone||timezone}</p>
  {(data&&(!canWrite||!data.provider.native||!data.hours.length||!data.services.length))&&<details className="native-setup-notices"><summary>{!data.hours.length&&!data.services.length?'Before booking: add bookable hours and a service':!data.hours.length?'Before booking: add bookable hours':!data.services.length?'Before booking: add an artist service':'Calendar setup and booking requirements'}</summary>  {!canWrite&&<p className="native-notice">Owner approval is required to manage this apprentice’s appointments and hours.</p>}
  {data&&!data.provider.native&&<p className="native-notice">{data.provider.label} manages this artist’s schedule. Local records are shown here; edit bookings in the connected provider.</p>}
  {data?.provider.native&&!data.hours.length&&<p className="native-notice">Set bookable hours before adding appointments or offering times through Maia. <button type="button" onClick={openHours}>Add bookable hours</button></p>}
  {data&&!data.services.length&&<p className="native-notice">Add an artist service in <a href={artistServicesHref(artistId)}>Services &amp; Pricing</a> before booking.</p>}
</details>}
  {data?.timeOff.length? <details><summary>Time off ({data.timeOff.length})</summary>{data.timeOff.map(row=><p key={row.id}>{row.label} · {new Date(row.startsAt).toLocaleString('en-US',{timeZone:data.timezone})} – {new Date(row.endsAt).toLocaleString('en-US',{timeZone:data.timezone})} {canEdit&&<button disabled={busy} onClick={async()=>{setBusy(true);try{const response=await fetch(`/api/calendar?artistId=${artistId}&id=${row.id}`,{method:'DELETE'});const body=await response.json();if(!response.ok)throw new Error(body.error);setRevision(x=>x+1);}catch(e){setError(e instanceof Error?e.message:'Unable to remove time off.');}finally{setBusy(false);}}}>Remove</button>}</p>)}</details>:null}
  {error&&!panel&&<div className="native-error-container"><p role="alert" className="native-error">Couldn't load the calendar. {error}</p><button type="button" onClick={()=>setRetryCount(x=>x+1)} disabled={loading}>Retry</button></div>}{notice&&<p role="status" className="native-notice">{notice}</p>}
  {loading?<p role="status">Loading calendar…</p>:view==='LIST'?<div className="native-list">{dates.map(day=><section key={day}><h3>{displayDate(day)}</h3>{daily(day).length?daily(day).map(row=><a key={row.id} href={`/appointments/${row.id}`} onClick={event=>{if(canEdit&&row.status==='CONFIRMED'){event.preventDefault();openMove(row);}}}><span>{timeLabel(row.startsAt)}–{timeLabel(row.endsAt)}</span><strong>{row.client} {row.lastName}</strong><small>{row.service||'Appointment'} · {row.status.replaceAll('_',' ')}</small></a>):<p>No appointments</p>}</section>)}</div>:<div className="native-grid-scroll"><div className={`native-grid ${view==='WEEK'?'native-week':''}`} style={{gridTemplateColumns:`54px repeat(${visibleDays.length},minmax(0,1fr))`}}><div className="native-time-heading"/>{visibleDays.map(day=><div className={`native-day-heading ${now&&localDateString(now,data?.timezone||timezone)===day?'native-today':''}`} key={day}>{displayDate(day)}</div>)}<div className="native-times">{nowMarker&&<time data-keep-colors className="native-now-label" dateTime={now!.toISOString()} style={{top:nowMarker.top}} aria-label={`Current time ${nowMarker.label}`}>{nowMarker.label}</time>}{gridHours.map(hour=><span key={hour}>{hour%12||12}{hour<12?'am':'pm'}</span>)}</div>{visibleDays.map(day=><div key={day} className="native-day" style={{height:gridHours.length*72}}>{nowMarker&&<div ref={day===nowMarker.day?currentTimeLine:undefined} data-keep-colors aria-hidden="true" className={`native-now-line ${day===nowMarker.day?'native-now-today':''}`} style={{top:nowMarker.top}}/>}{gridHours.map(hour=><button key={hour} type="button" className="native-empty-slot" style={{top:(hour-firstHour)*72}} aria-label={`Add appointment ${displayDate(day)} at ${clock(hour*60)}`} disabled={!canEdit||!data?.services.length||!data?.hours.length} onClick={()=>openBooking(day,clock(hour*60))}/>)}{data?.timeOff.filter(row=>localDateString(new Date(row.startsAt),data.timezone)<=day&&localDateString(new Date(row.endsAt),data.timezone)>=day).map(row=>{const start=localDateString(new Date(row.startsAt),data.timezone)<day?firstHour*60:calendarMinute(row.startsAt,data.timezone);const end=localDateString(new Date(row.endsAt),data.timezone)>day?lastHour*60:calendarMinute(row.endsAt,data.timezone);return <div key={row.id} className="native-time-off" style={{top:Math.max(0,(start-firstHour*60)*1.2),height:Math.max(0,(Math.min(end,lastHour*60)-Math.max(start,firstHour*60))*1.2)}}>{row.label}</div>;})}{daily(day).map(row=>{const start=calendarMinute(row.startsAt,data?.timezone||timezone),length=(new Date(row.endsAt).getTime()-new Date(row.startsAt).getTime())/60000;return <a className={`native-event ${row.status==='PAYMENT_PENDING'?'native-pending':''}`} key={row.id} href={`/appointments/${row.id}`} onClick={event=>{if(canEdit&&row.status==='CONFIRMED'){event.preventDefault();openMove(row);}}} style={{top:(start-firstHour*60)*1.2,height:Math.max(30,length*1.2-3)}}><strong>{timeLabel(row.startsAt)} · {row.client} {row.lastName}</strong><span>{row.service||'Appointment'}</span><small>{row.status==='PAYMENT_PENDING'?(row.holdExpiresAt&&new Date(row.holdExpiresAt)>new Date()?'Payment pending · temporarily held':'Payment pending · not reserved'):row.status.replaceAll('_',' ')}</small></a>;})}</div>)}</div></div>}
  {panel&&<dialog className="native-dialog" ref={dialog} onCancel={event=>{if(busy)event.preventDefault();else setPanel(null);}}><form onSubmit={submit}><header><h2>{panel==='BOOK'?'Create appointment':panel==='MOVE'?'Reschedule appointment':panel==='OFF'?'Add time off':'Repeating bookable hours'}</h2><button type="button" aria-label="Close calendar editor" disabled={busy} onClick={()=>setPanel(null)}>×</button></header><p>{artistName} · {data?.timezone}</p>
   {panel==='OFF'?<><label>Label<input name="label" defaultValue="Time off" required maxLength={100}/></label><label>From<input type="datetime-local" required value={localStart} onChange={event=>setLocalStart(event.target.value)}/></label><label>Until<input name="localEnd" type="datetime-local" required defaultValue={date+'T17:00'}/></label><p>Maia will not offer this time. Existing appointments must be moved first.</p></>:panel==='MOVE'?<><p>{moving?.client} · {moving?.service}. The duration, price and deposit stay the same.</p><label>New start time<input type="datetime-local" required value={localStart} onChange={event=>setLocalStart(event.target.value)}/></label><p><a href={`/appointments/${moving?.id}`}>View appointment details</a></p></>:panel==='HOURS'?<><BookableHoursFields hours={hours} onChange={setHours} busy={busy}/></>:<><div className="native-walk-in-toggle"><label><input type="checkbox" checked={isWalkIn} onChange={event=>setIsWalkIn(event.target.checked)}/> Walk-in</label><p>{WALK_IN_HELPER_TEXT}</p></div>{isWalkIn?<><label>Service<select required value={serviceId} onChange={event=>selectService(event.target.value)}><option value="">Select a service</option>{data?.services.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>{!data?.services.length&&<p>No services available. Add services in <a href={artistServicesHref(artistId)}>Services &amp; Pricing</a>.</p>}<h3>Date and time</h3><label>Start time<input type="datetime-local" required value={localStart} onChange={event=>setLocalStart(event.target.value)}/></label><div className="native-form-row"><label>Duration · minutes<input type="number" required min={5} max={1440} value={duration} onChange={event=>setDuration(Number(event.target.value))}/></label><label>Approved price · $<input type="number" required min={0} max={100000} step="0.01" value={price} onChange={event=>setPrice(event.target.value)}/></label></div><p className="native-notice">Walk-in appointment · no name or contact details needed. They won't receive confirmation, reminders, or follow-ups.</p></>:<><AppointmentSelection itemsError={itemsError} items={items} plannedItemIds={plannedItemIds} onItems={setPlannedItemIds} clients={data?.clients||[]} services={data?.services||[]} clientId={clientId} onClient={setClientId} clientName={clientName} onName={setClientName} phone={clientPhone} onPhone={setClientPhone} serviceId={serviceId} onService={selectService}/>
    <h3>Date and time</h3>
    <label>Start time<input type="datetime-local" required value={localStart} onChange={event=>setLocalStart(event.target.value)}/></label><div className="native-form-row"><label>Duration · minutes<input type="number" required min={5} max={1440} value={duration} onChange={event=>setDuration(Number(event.target.value))}/></label><label>Approved price · $<input type="number" required min={0} max={100000} step="0.01" value={price} onChange={event=>setPrice(event.target.value)}/></label></div>
    <label>Block extra time<select value={extraMinutes} onChange={event=>setExtraMinutes(Number(event.target.value))}>{[0,15,30,45,60,90,120,180,240].map(minutes=><option value={minutes} key={minutes}>{minutes} minutes</option>)}</select></label><p><strong>Total duration: {duration+extraMinutes} minutes</strong> · Extra time does not change the price or deposit.</p>
    <p className="native-notice">{deposit==null?'Check the service deposit settings.':deposit>0?`Deposit required: $${(deposit/100).toFixed(2)}. This saves an unpaid request; the slot is not reserved until payment is confirmed. No payment link is sent by this form.`:'No deposit required. Saving confirms the appointment.'}</p></>}
   </>}{error&&<p role="alert" className="native-error">{error}</p>}<footer><button type="button" disabled={busy} onClick={()=>setPanel(null)}>Cancel</button><button className="native-primary" disabled={busy||!canEdit}>{busy?'Saving…':panel==='HOURS'?'Save hours':panel==='MOVE'?'Save new time':panel==='OFF'?'Save time off':panel==='BOOK'&&isWalkIn?'Create walk-in':panel==='BOOK'&&deposit?'Save payment-pending appointment':'Confirm appointment'}</button></footer></form></dialog>}
 </section>;
}
