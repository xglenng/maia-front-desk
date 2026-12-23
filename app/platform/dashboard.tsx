'use client';
import PilotPassAdmin from '@/components/pilot-pass-admin';
import {useEffect,useState} from 'react';
import type {PlanSummary} from '@/packages/billing/plan-summary.server';
import './platform.css';
type Artist={id:string;organization_id:string;display_name:string;studio:string;aiRuns:number;inputTokens:number;outputTokens:number;estimatedCostUsd:number|null;smsMessages:number;estimatedSmsSegments:number;mmsMessages:number};
type Plan=Partial<PlanSummary>&{status:string};
export default function PlatformDashboard(){
 const [month,setMonth]=useState(new Date().toISOString().slice(0,7));
 const [artists,setArtists]=useState<Artist[]>([]),[plans,setPlans]=useState<Record<string,Plan>>({});
 const [loading,setLoading]=useState(true),[plansLoading,setPlansLoading]=useState(false),[error,setError]=useState(''),[planError,setPlanError]=useState('');
 const [search,setSearch]=useState(''),[page,setPage]=useState(0),[version,setVersion]=useState(0);
 useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');
 fetch(`/api/usage?scope=platform&month=${encodeURIComponent(month)}`,{cache:'no-store',signal:controller.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load usage.');setArtists(data.artists);}).catch(reason=>{if(!controller.signal.aborted)setError(reason.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[month,version]);
 const filtered=artists.filter(row=>`${row.display_name} ${row.studio}`.toLowerCase().includes(search.toLowerCase()));
 const visible=filtered.slice(page*20,(page+1)*20);
 const studioIds=Array.from(new Set(visible.map(row=>row.organization_id))).sort().join(',');
 useEffect(()=>{if(!studioIds)return;const controller=new AbortController();setPlansLoading(true);setPlanError('');setPlans({});
 fetch(`/api/platform/plans?studios=${encodeURIComponent(studioIds)}`,{cache:'no-store',signal:controller.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load plans.');setPlans(data.plans);}).catch(reason=>{if(!controller.signal.aborted)setPlanError(reason.message);}).finally(()=>{if(!controller.signal.aborted)setPlansLoading(false);});return()=>controller.abort();},[studioIds,version]);
 const totals=artists.reduce((sum,row)=>({runs:sum.runs+row.aiRuns,tokens:sum.tokens+row.inputTokens+row.outputTokens,sms:sum.sms+row.smsMessages,segments:sum.segments+row.estimatedSmsSegments}),{runs:0,tokens:0,sms:0,segments:0});
 return <main className="platform-dashboard"><a href="/settings">← Settings</a><header><div><p className="platform-eyebrow">Private platform administration</p><h1>Maia dashboard</h1></div><button onClick={()=>setVersion(v=>v+1)} disabled={loading||plansLoading}>Refresh</button></header>
 <p>Artist usage is measured by calendar month in UTC. Subscription plans belong to studios and appear beside each of their artists.</p>
 <div className="platform-filters"><label>Usage month<input type="month" value={month} onChange={event=>{setMonth(event.target.value);setPage(0);}}/></label><label>Find artist or studio<input type="search" value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}}/></label></div>
 {error?<p role="alert">{error}</p>:loading?<p role="status">Loading artists and usage…</p>:<><section className="platform-totals" aria-label="Platform totals">{Object.entries({'Onboarded artists':artists.length,'Studios':new Set(artists.map(a=>a.organization_id)).size,'AI runs':totals.runs,'AI tokens':totals.tokens,'SMS messages':totals.sms,'Estimated SMS segments':totals.segments}).map(([label,value])=><div key={label}><span>{label}</span><strong>{value.toLocaleString()}</strong></div>)}</section>
 <p>SMS segments and AI costs are estimates, not provider invoices. Known failed SMS sends are excluded. Missing token or rate data is shown as unavailable.</p>
 {planError&&<p role="alert">{planError}</p>}{plansLoading&&<p role="status">Checking current plans in Stripe…</p>}
 <div className="platform-artists">{visible.map(artist=>{const plan=plans[artist.organization_id];return <article key={artist.id}><h2>{artist.display_name}</h2><p>{artist.studio}</p><dl>{Object.entries({'AI runs':artist.aiRuns,'Input tokens':artist.inputTokens,'Output tokens':artist.outputTokens,'Estimated AI cost':artist.estimatedCostUsd===null?'Unavailable':`$${artist.estimatedCostUsd.toFixed(4)}`,'SMS messages':artist.smsMessages,'Estimated SMS segments':artist.estimatedSmsSegments,'MMS messages':artist.mmsMessages}).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{typeof value==='number'?value.toLocaleString():value}</dd></div>)}</dl>
 <section className="platform-plan"><h3>Current studio plan</h3>{!plan?<p>{plansLoading?'Checking…':'Unavailable'}</p>:plan.status==='not_subscribed'?<p>No subscription recorded</p>:plan.status==='unavailable'?<p>Unable to verify with Stripe</p>:<><strong>{plan.name}</strong><p>{plan.status.replaceAll('_',' ')}{plan.testMode?' · Test mode':''}</p>{plan.amountCents!==null&&plan.amountCents!==undefined&&<p>{new Intl.NumberFormat('en-US',{style:'currency',currency:plan.currency||'USD'}).format(plan.amountCents/100)} / {plan.intervalCount===1?'':plan.intervalCount+' '}{plan.interval}</p>}{plan.trialEnd&&<p>Trial ends {new Date(plan.trialEnd*1000).toLocaleDateString()}</p>}{plan.cancelAtPeriodEnd&&<p>Cancellation scheduled</p>}</>}</section><PilotPassAdmin organizationId={artist.organization_id} studio={artist.studio}/></article>;})}</div>
 {!filtered.length&&<p>No matching artists.</p>}<nav aria-label="Artist pages"><button disabled={page===0} onClick={()=>setPage(v=>v-1)}>Previous</button><span>Page {page+1} of {Math.max(1,Math.ceil(filtered.length/20))}</span><button disabled={(page+1)*20>=filtered.length} onClick={()=>setPage(v=>v+1)}>Next</button></nav></>}
 </main>;
}
