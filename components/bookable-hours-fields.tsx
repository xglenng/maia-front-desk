'use client';
import type {Dispatch,SetStateAction} from 'react';
export type BookableHours=Array<{dayOfWeek:number;startMinute:number;endMinute:number}>;
const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function clock(value:number){return `${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;}
function minute(value:string){const [hour,min]=value.split(':').map(Number);return hour*60+min;}
export default function BookableHoursFields({hours,onChange,busy}:{hours:BookableHours;onChange:Dispatch<SetStateAction<BookableHours>>;busy:boolean}){
 return <><p>These are the hours Maia can offer every week. Existing appointments are kept. Leave a day out to keep it closed. Until 00:00 means midnight at the end of that day.</p>{hours.map((row,index)=><div key={index} className="native-hours-row"><label>Day<select value={row.dayOfWeek} onChange={event=>onChange(rows=>rows.map((r,i)=>i===index?{...r,dayOfWeek:Number(event.target.value)}:r))}>{weekdays.map((day,i)=><option key={day} value={i}>{day}</option>)}</select></label><label>From<input type="time" required value={clock(row.startMinute)} onChange={event=>onChange(rows=>rows.map((r,i)=>i===index?{...r,startMinute:minute(event.target.value)}:r))}/></label><label>Until<input type="time" required value={row.endMinute===1440?'00:00':clock(row.endMinute)} onChange={event=>onChange(rows=>rows.map((r,i)=>i===index?{...r,endMinute:minute(event.target.value)||1440}:r))}/></label><button type="button" aria-label={`Remove hours ${index+1}`} onClick={()=>onChange(rows=>rows.filter((_,i)=>i!==index))}>×</button></div>)}<button type="button" disabled={hours.length>=28||busy} onClick={()=>onChange(rows=>[...rows,{dayOfWeek:1,startMinute:540,endMinute:1020}])}>+ Add hours</button></>;
}

const weekOrder = [1, 2, 3, 4, 5, 6, 0];
const maxPeriods = 28;

export function WeeklyBookableHoursFields({ hours, onChange, busy }: {
  hours: BookableHours;
  onChange: Dispatch<SetStateAction<BookableHours>>;
  busy: boolean;
}) {
  function addPeriod(dayOfWeek: number) {
    const day = hours.filter(row => row.dayOfWeek === dayOfWeek).sort((a,b) => a.startMinute-b.startMinute);
    let startMinute = 540;
    for (const row of day) {
      if (row.endMinute <= startMinute) continue;
      if (row.startMinute > startMinute) {
        return { dayOfWeek, startMinute, endMinute: Math.min(startMinute + 60, row.startMinute) };
      }
      startMinute = row.endMinute;
    }
    return startMinute < 1440 ? { dayOfWeek, startMinute, endMinute: Math.min(startMinute + (day.length ? 60 : 480),1440) } : null;
  }

  const missingWeekdays = weekOrder.slice(0,5).filter(day => !hours.some(row => row.dayOfWeek === day));
  return <fieldset disabled={busy} className="weekly-hours-fields">
    <div className="weekly-hours-tools">
      <p>Turn on the days clients can book. Add a second time block for breaks or split shifts.</p>
      {missingWeekdays.length > 0 && <button type="button" className="scheduling-secondary"
        disabled={hours.length + missingWeekdays.length > maxPeriods}
        onClick={() => onChange(rows => [...rows, ...missingWeekdays.map(dayOfWeek => ({ dayOfWeek, startMinute: 540, endMinute: 1020 }))])}>
        Add missing weekdays, 9 am–5 pm
      </button>}
    </div>
    {weekOrder.map(day => {
      const periods = hours.map((row,index) => ({ row,index })).filter(({row}) => row.dayOfWeek === day);
      const suggested = addPeriod(day);
      return <section key={day} className="weekly-hours-day" aria-label={weekdays[day]}>
        <div className="weekly-hours-day-header">
          <label><input type="checkbox" checked={periods.length > 0} disabled={!periods.length && hours.length >= maxPeriods}
            onChange={event => {
              if (event.target.checked && suggested) onChange(rows => [...rows,suggested]);
              else onChange(rows => rows.filter(row => row.dayOfWeek !== day));
            }}/>{weekdays[day]}</label>
          {!periods.length && <span>Closed</span>}
        </div>
        {periods.map(({row,index}, number) => <div className="weekly-hours-period" key={index}>
          <label>From<input type="time" aria-label={`${weekdays[day]} start ${number+1}`} required
            value={Number.isFinite(row.startMinute) ? clock(row.startMinute) : ''}
            onChange={event => {
              const startMinute = event.target.value ? minute(event.target.value) : NaN;
              onChange(rows => rows.map((item,i) => i===index ? {...item,startMinute} : item));
            }}/></label>
          <label>Until<input type="time" aria-label={`${weekdays[day]} end ${number+1}`} required
            value={Number.isFinite(row.endMinute) ? (row.endMinute===1440?'00:00':clock(row.endMinute)) : ''}
            onChange={event => {
              const endMinute = event.target.value ? (minute(event.target.value)||1440) : NaN;
              onChange(rows => rows.map((item,i) => i===index ? {...item,endMinute} : item));
            }}/></label>
          <button type="button" className="scheduling-secondary" aria-label={`Remove ${weekdays[day]} time block ${number+1}`}
            onClick={() => onChange(rows => rows.filter((_,i) => i!==index))}>×</button>
        </div>)}
        {periods.length > 0 && <button type="button" className="scheduling-secondary" disabled={!suggested||hours.length>=maxPeriods}
          aria-label={`Add time block for ${weekdays[day]}`}
          onClick={() => { if (suggested) onChange(rows => [...rows,suggested]); }}>Add time block</button>}
      </section>;
    })}
    <p className="weekly-hours-note">An end time of midnight closes the day at 12 am.</p>
  </fieldset>;
}
