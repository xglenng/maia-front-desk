'use client';
import {useEffect,useState,FormEvent} from 'react';
import SignedFormArchive from '@/components/signed-form-archive';
import {useParams} from 'next/navigation';
import '@/components/mobile-flow.css';
import './style.css';
type Client={id:string;firstName:string;lastName:string|null;phone:string|null;email:string|null;notes:string|null;updatedAt:string};
export default function EditClient(){
 const {id}=useParams<{id:string}>();
 const [client,setClient]=useState<Client|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const abort=new AbortController();setClient(null);setError('');fetch(`/api/clients/${encodeURIComponent(id)}`,{cache:'no-store',signal:abort.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load client.');setClient(data.client);}).catch(e=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:'Unable to load client.');});return()=>abort.abort();},[id]);
 function change(key:keyof Client,value:string){setClient(current=>current?{...current,[key]:value}:null);}
 async function save(event:FormEvent){event.preventDefault();if(!client||busy)return;setBusy(true);setError('');try{
 const {id:clientId,...body}=client;
 const response=await fetch(`/api/clients/${clientId}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,lastName:body.lastName||'',notes:body.notes||''})});const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to save client.');window.location.assign('/?view=Clients');
 }catch(e){setError(e instanceof Error?e.message:'Unable to save client.');setBusy(false);}}
 return <div className="flow-surface client-edit-surface"><main className="maia-flow"><header><a href="/?view=Clients" aria-label="Return to clients">←</a><strong>Edit client</strong><span/></header><h1>Client details</h1><p>Update contact details while keeping appointment and conversation history.</p>
 {!client&&!error&&<p role="status">Loading client…</p>}{error&&<p className="flow-error" role="alert">{error}</p>}
 {client&&<form onSubmit={save}><fieldset disabled={busy}>
 <label>First name<input required maxLength={120} autoComplete="given-name" value={client.firstName} onChange={e=>change('firstName',e.target.value)}/></label>
 <label>Last name<input maxLength={120} autoComplete="family-name" value={client.lastName||''} onChange={e=>change('lastName',e.target.value)}/></label>
 <label>Phone<input type="tel" maxLength={60} autoComplete="tel" value={client.phone||''} onChange={e=>change('phone',e.target.value)}/></label>
 <label>Email<input type="email" maxLength={254} autoComplete="email" value={client.email||''} onChange={e=>change('email',e.target.value)}/></label>
 <label>Notes<textarea rows={5} maxLength={10000} value={client.notes||''} onChange={e=>change('notes',e.target.value)}/></label>
 <p>SMS consent is managed separately. Changing the phone number requires new consent before texting that number.</p>
 <footer><button className="flow-primary" data-keep-colors type="submit">{busy?'Saving…':'Save client'}</button><a className="flow-secondary" href="/?view=Clients">Return to clients</a></footer>
 </fieldset></form>}
 {client&&<SignedFormArchive key={client.id} clientId={client.id} embedded/>}
 </main></div>;
}
