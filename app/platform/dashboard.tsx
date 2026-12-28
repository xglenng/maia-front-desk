'use client';
import PlatformNavigation from '@/components/platform-navigation';
import PilotPassAdmin from '@/components/pilot-pass-admin';
import {useEffect,useRef,useState} from 'react';
import type {PlanSummary} from '@/packages/billing/plan-summary.server';
import './platform.css';
type Artist={id:string;organization_id:string;display_name:string;studio:string;aiRuns:number;inputTokens:number;outputTokens:number;estimatedCostUsd:number|null;smsMessages:number;estimatedSmsSegments:number;mmsMessages:number};
type Plan=Partial<PlanSummary>&{status:string};
export default function PlatformDashboard(){
 const dialog=useRef<HTMLDialogElement>(null);
 const [selected,setSelected]=useState<Artist|null>(null);
 const [signupEmails,setSignupEmails]=useState<Record<string,string|null>>({});
 useEffect(()=>{if(selected&&!dialog.current?.open)dialog.current?.showModal();else if(!selected&&dialog.current?.open)dialog.current.close();},[selected]);
 const [month,setMonth]=useState(new Date().toISOString().slice(0,7));
 const [artists,setArtists]=useState<Artist[]>([]),[plans,setPlans]=useState<Record<string,Plan>>({});
 const [loading,setLoading]=useState(true),[plansLoading,setPlansLoading]=useState(false),[error,setError]=useState(''),[planError,setPlanError]=useState('');
 const [search,setSearch]=useState(''),[page,setPage]=useState(0),[version,setVersion]=useState(0);
 useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');
 fetch(`/api/usage?scope=platform&month=${encodeURIComponent(month)}`,{cache:'no-store',signal:controller.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load usage.');setArtists(data.artists);}).catch(reason=>{if(!controller.signal.aborted)setError(reason.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[month,version]);
 const filtered=artists.filter(row=>`${row.display_name} ${row.studio}`.toLowerCase().includes(search.toLowerCase()));
 const visible=filtered.slice(page*20,(page+1)*20);
 const studioIds=Array.from(new Set(visible.map(row=>row.organization_id))).sort().join(',');
 useEffect(()=>{if(!studioIds)return;const controller=new AbortController();setPlansLoading(true);setPlanError('');setPlans({});setSignupEmails({});
 fetch(`/api/platform/plans?studios=${encodeURIComponent(studioIds)}`,{cache:'no-store',signal:controller.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load plans.');setPlans(data.plans);setSignupEmails(data.signupEmails||{});}).catch(reason=>{if(!controller.signal.aborted)setPlanError(reason.message);}).finally(()=>{if(!controller.signal.aborted)setPlansLoading(false);});return()=>controller.abort();},[studioIds,version]);
 const totals=artists.reduce((sum,row)=>({runs:sum.runs+row.aiRuns,tokens:sum.tokens+row.inputTokens+row.outputTokens,sms:sum.sms+row.smsMessages,segments:sum.segments+row.estimatedSmsSegments}),{runs:0,tokens:0,sms:0,segments:0});
 return <main className="platform-dashboard"><PlatformNavigation/><header><div><p className="platform-eyebrow">Private platform administration</p><h1>Maia dashboard</h1></div><button onClick={()=>setVersion(v=>v+1)} disabled={loading||plansLoading}>Refresh</button></header>
 <p>Artist usage is measured by calendar month in UTC. Subscription plans belong to studios and appear beside each of their artists.</p>
 <div className="platform-filters"><label>Usage month<input type="month" value={month} onChange={event=>{setMonth(event.target.value);setPage(0);}}/></label><label>Find artist or studio<input type="search" value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}}/></label></div>
 {error?<p role="alert">{error}</p>:loading?<p role="status">Loading artists and usage…</p>:<><section className="platform-totals" aria-label="Platform totals">{Object.entries({'Onboarded artists':artists.length,'Studios':new Set(artists.map(a=>a.organization_id)).size,'AI runs':totals.runs,'AI tokens':totals.tokens,'SMS messages':totals.sms,'Estimated SMS segments':totals.segments}).map(([label,value])=><div key={label}><span>{label}</span><strong>{value.toLocaleString()}</strong></div>)}</section>
 <p>SMS segments and AI costs are estimates, not provider invoices. Known failed SMS sends are excluded. Missing token or rate data is shown as unavailable.</p>
 {planError&&<p role="alert">{planError}</p>}{plansLoading&&<p role="status">Checking current plans in Stripe…</p>}
 <div className="platform-table-wrap"><table className="platform-artists"><caption className="platform-sr-only">Artists, studio signup accounts, subscription plans, and monthly usage</caption><thead><tr><th scope="col">Artist / provider</th><th scope="col">Studio</th><th scope="col">Studio signup email</th><th scope="col">Studio plan</th><th scope="col">AI runs</th><th scope="col">SMS messages</th><th scope="col">Details</th></tr></thead><tbody>{visible.map(artist=>{const plan=plans[artist.organization_id];return <tr key={artist.id}><th scope="row">{artist.display_name}</th><td>{artist.studio}</td><td>{signupEmails[artist.organization_id]||(plansLoading?'Loading…':'Unavailable')}</td><td>{plan?.name||(plan?.status==='not_subscribed'?'No subscription recorded':plansLoading?'Checking…':'Unavailable')}</td><td>{artist.aiRuns.toLocaleString()}</td><td>{artist.smsMessages.toLocaleString()}</td><td><button type="button" aria-label={`View details for ${artist.display_name} at ${artist.studio}`} onClick={()=>setSelected(artist)}>View details</button></td></tr>;})}</tbody></table></div>
 <dialog ref={dialog} className="platform-details" aria-labelledby="platform-details-title" onCancel={()=>setSelected(null)} onClose={()=>setSelected(null)}>{selected&&<><header><div><h2 id="platform-details-title">{selected.display_name}</h2><p>{selected.studio}</p></div><button type="button" autoFocus aria-label="Close artist details" onClick={()=>setSelected(null)}>Close</button></header><p className="platform-email">Studio signup email: {signupEmails[selected.organization_id]||'Unavailable'}</p><p>Usage for {month} · UTC</p><dl>{Object.entries({'AI runs':selected.aiRuns,'Input tokens':selected.inputTokens,'Output tokens':selected.outputTokens,'Estimated AI cost':selected.estimatedCostUsd===null?'Unavailable':`$${selected.estimatedCostUsd.toFixed(4)}`,'SMS messages':selected.smsMessages,'Estimated SMS segments':selected.estimatedSmsSegments,'MMS messages':selected.mmsMessages}).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{typeof value==='number'?value.toLocaleString():value}</dd></div>)}</dl><section className="platform-plan"><h3>Current studio plan</h3><StudioPlan plan={plans[selected.organization_id]} loading={plansLoading}/></section><PilotPassAdmin organizationId={selected.organization_id} studio={selected.studio}/></>}</dialog>
 {!filtered.length&&<p>No matching artists.</p>}<nav aria-label="Artist pages"><button disabled={page===0} onClick={()=>setPage(v=>v-1)}>Previous</button><span>Page {page+1} of {Math.max(1,Math.ceil(filtered.length/20))}</span><button disabled={(page+1)*20>=filtered.length} onClick={()=>setPage(v=>v+1)}>Next</button></nav></>}
 </main>;
}

function StudioPlan({plan,loading}:{plan:Plan|undefined;loading:boolean}){
 if(!plan)return <p>{loading?'Checking…':'Unavailable'}</p>;
 if(plan.status==='not_subscribed')return <p>No subscription recorded</p>;
 if(plan.status==='unavailable')return <p>Unable to verify with Stripe</p>;
 return <><strong>{plan.name}</strong><p>{plan.status.replaceAll('_',' ')}{plan.testMode?' · Test mode':''}</p>{plan.amountCents!==null&&plan.amountCents!==undefined&&<p>{new Intl.NumberFormat('en-US',{style:'currency',currency:plan.currency||'USD'}).format(plan.amountCents/100)} / {plan.intervalCount===1?'':plan.intervalCount+' '}{plan.interval}</p>}{plan.trialEnd&&<p>Trial ends {new Date(plan.trialEnd*1000).toLocaleDateString()}</p>}{plan.cancelAtPeriodEnd&&<p>Cancellation scheduled</p>}</>;
}
