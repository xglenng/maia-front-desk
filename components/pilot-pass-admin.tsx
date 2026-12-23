'use client';
import {useEffect,useState} from 'react';
import ReplyModal from './reply-modal';
import './catalog-editor-modal.css';
import {BILLING_PLANS,type PlanId} from '@/packages/billing/plans';
type Pass={id:string;plan_id:PlanId;expires_at:string;redeemed_at:string|null;revoked_at:string|null};
export default function PilotPassAdmin({organizationId,studio}:{organizationId:string;studio:string}){
 const [open,setOpen]=useState(false),[passes,setPasses]=useState<Pass[]>([]),[plan,setPlan]=useState<PlanId>('starter'),[aiAddon,setAiAddon]=useState(false),[end,setEnd]=useState(''),[code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(){const r=await fetch('/api/platform/pilot-passes?'+new URLSearchParams({organizationId}),{cache:'no-store'});const b=await r.json();if(!r.ok)throw Error(b.error);setPasses(b.passes);}
 useEffect(()=>{if(open){setEnd(new Date(Date.now()+30*86400000).toISOString().slice(0,10));void load().catch(e=>setError(e.message));}},[open,organizationId]);
 async function mutate(action:'ISSUE'|'REVOKE',id?:string){if(busy)return;setBusy(true);setError('');try{const r=await fetch('/api/platform/pilot-passes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action==='ISSUE'?{action,organizationId,plan,aiAddon:plan!=='premium'&&aiAddon,expiresAt:new Date(end+'T23:59:59Z').toISOString()}:{action,organizationId,id})});const b=await r.json();if(!r.ok)throw Error(b.error||'Unable to update pass.');if(b.code)setCode(b.code);await load();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <><button onClick={()=>{setCode('');setError('');setOpen(true);}}>Manage pilot passes</button>{open&&<ReplyModal title={'Pilot passes · '+studio} busy={busy} error={error} className="catalog-editor-modal" onClose={()=>{setOpen(false);setCode('');}}>
 <p>Invite only. Each pass belongs to this studio, expires at the end of the chosen date in UTC, and can be revoked. Nothing is emailed automatically.</p>
 {code?<section><label>Copy this pass now; it is shown only once<textarea readOnly value={code} rows={3}/></label><p>Share it privately with this studio’s owner. Existing paid subscriptions are not cancelled by a pilot pass.</p></section>:<form onSubmit={e=>{e.preventDefault();void mutate('ISSUE');}}><label>Plan<select value={plan} onChange={e=>{setPlan(e.target.value as PlanId);setAiAddon(false);}}>{BILLING_PLANS.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>{plan!=='premium'&&<label><input type="checkbox" checked={aiAddon} onChange={e=>setAiAddon(e.target.checked)}/> Include AI add-on</label>}<label>Expiration date (UTC)<input required type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><button disabled={busy}>Issue studio-specific pass</button></form>}
 <h3>Existing passes</h3>{passes.length?passes.map(p=><p key={p.id}>{p.plan_id} · expires {new Date(p.expires_at).toLocaleString()} · {p.revoked_at?'Revoked':p.redeemed_at?'Redeemed':'Not redeemed'} {!p.revoked_at&&<button disabled={busy} onClick={()=>void mutate('REVOKE',p.id)}>Revoke pass</button>}</p>):<p>No passes issued.</p>}
 </ReplyModal>}</>;
}
