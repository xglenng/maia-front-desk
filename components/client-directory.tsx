'use client';
import {useEffect,useRef,useState,FormEvent} from 'react';
import {useSession} from '@/components/session-gate';
type Client={id:string;name:string;email:string|null;phone:string|null;createdAt:string};
type Editable={id:string;firstName:string;lastName:string|null;email:string|null;phone:string|null;notes:string|null;updatedAt:string};
export default function ClientDirectory({clients}:{clients:Client[]}){
 const user=useSession(),dialog=useRef<HTMLDialogElement>(null);
 const [rows,setRows]=useState(clients),[search,setSearch]=useState(''),[editing,setEditing]=useState<Editable|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>setRows(clients),[clients]);
 async function edit(id:string){setBusy(true);setError('');setNotice('');try{
  const response=await fetch(`/api/clients/${id}`,{cache:'no-store'}),data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load client.');setEditing(data.client);dialog.current?.showModal();
 }catch(e){setError(e instanceof Error?e.message:'Unable to load client.');}finally{setBusy(false);}}
 function change(key:keyof Editable,value:string){setEditing(current=>current?{...current,[key]:value}:null);}
 async function save(event:FormEvent){event.preventDefault();if(!editing||busy)return;setBusy(true);setError('');try{
 const {id,...body}=editing;const response=await fetch(`/api/clients/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,lastName:body.lastName||'',notes:body.notes||''})}),data=await response.json();if(!response.ok)throw Error(data.error||'Unable to save client.');
 const c=data.client;setRows(current=>current.map(row=>row.id===id?{...row,name:[c.firstName,c.lastName].filter(Boolean).join(' '),phone:c.phone,email:c.email}:row));dialog.current?.close();setEditing(null);setNotice(data.phoneChanged?'Client saved. SMS consent must be collected separately for the new phone number.':'Client saved.');
 }catch(e){setError(e instanceof Error?e.message:'Unable to save client.');}finally{setBusy(false);}}
 return <div className="content"><div className="panel clients-panel"><div className="panel-head"><div><h2>Clients</h2><p>{rows.length} clients</p></div>{user?.role==='OWNER'&&<a className="primary-btn client-add-button" href="/clients/new" aria-label="Add client"><span className="client-add-icon" aria-hidden="true">+</span><span className="client-add-label">Add client</span></a>}</div>
 {notice&&<p role="status">{notice}</p>}{error&&!editing&&<p role="alert">{error}</p>}
 <div className="client-search">⌕ <input aria-label="Search clients" placeholder="Search clients by name, phone, or email" value={search} onChange={e=>setSearch(e.target.value)}/></div>
 <table><thead><tr><th>Client</th><th>Created</th><th>Phone</th><th>Email</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{rows.filter(c=>[c.name,c.phone,c.email].some(v=>v?.toLowerCase().includes(search.toLowerCase()))).map(c=><tr key={c.id}><td><div className="table-client"><div className="avatar small">{c.name.split(' ').map(x=>x[0]).join('')}</div><strong>{c.name}</strong></div></td><td data-label="Created">{new Date(c.createdAt).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</td><td data-label="Phone">{c.phone??'—'}</td><td data-label="Email">{c.email??'—'}</td><td data-label="Status"><span className="pill confirmed">Active</span></td><td className="client-row-actions"><button type="button" className="client-edit-button" disabled={busy} onClick={()=>edit(c.id)} aria-label={`Edit ${c.name}`}>Edit</button></td></tr>)}</tbody></table>
 <dialog ref={dialog} className="client-edit-dialog" onCancel={event=>{if(busy)event.preventDefault();else{setEditing(null);setError('');}}}>
 {editing&&<form onSubmit={save}><h2>Edit client</h2><p>Update contact details without changing appointment or conversation history.</p>
 <label>First name<input required maxLength={120} autoFocus value={editing.firstName} onChange={e=>change('firstName',e.target.value)}/></label>
 <label>Last name<input maxLength={120} value={editing.lastName||''} onChange={e=>change('lastName',e.target.value)}/></label>
 <label>Phone<input type="tel" value={editing.phone||''} onChange={e=>change('phone',e.target.value)}/></label>
 <label>Email<input type="email" maxLength={254} value={editing.email||''} onChange={e=>change('email',e.target.value)}/></label>
 <label>Notes<textarea maxLength={10000} rows={4} value={editing.notes||''} onChange={e=>change('notes',e.target.value)}/></label>
 <p>SMS consent is managed separately. Changing the phone number requires new consent before texting that number.</p>
 {error&&<p role="alert">{error}</p>}<div className="client-edit-actions"><button type="button" disabled={busy} onClick={()=>{dialog.current?.close();setEditing(null);setError('');}}>Cancel</button><button type="submit" disabled={busy}>{busy?'Saving…':'Save client'}</button></div></form>}
 </dialog></div></div>;
}
