'use client';
import {useEffect,useState} from 'react';
import {useSession} from '@/components/session-gate';
type Client={id:string;name:string;email:string|null;phone:string|null;createdAt:string};
export default function ClientDirectory({clients}:{clients:Client[]}){
 const user=useSession();
 const [rows,setRows]=useState(clients),[search,setSearch]=useState('');
 useEffect(()=>setRows(clients),[clients]);
 return <div className="content"><div className="panel clients-panel"><div className="panel-head"><div><h2>Clients</h2><p>{rows.length} clients</p></div>{user?.role==='OWNER'&&<a className="primary-btn client-add-button" href="/clients/new" aria-label="Add client"><span className="client-add-icon" aria-hidden="true">+</span><span className="client-add-label">Add client</span></a>}</div>
 <div className="client-search">⌕ <input aria-label="Search clients" placeholder="Search clients by name, phone, or email" value={search} onChange={e=>setSearch(e.target.value)}/></div>
 <table><thead><tr><th>Client</th><th>Created</th><th>Phone</th><th>Email</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{rows.filter(c=>[c.name,c.phone,c.email].some(v=>v?.toLowerCase().includes(search.toLowerCase()))).map(c=><tr key={c.id}><td><div className="table-client"><div className="avatar small">{c.name.split(' ').map(x=>x[0]).join('')}</div><strong>{c.name}</strong></div></td><td data-label="Created">{new Date(c.createdAt).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</td><td data-label="Phone">{c.phone??'—'}</td><td data-label="Email">{c.email??'—'}</td><td data-label="Status"><span className="pill confirmed">Active</span></td><td className="client-row-actions"><a className="client-edit-button" href={`/clients/${c.id}/edit`} aria-label={`Edit ${c.name}`}>Edit</a></td></tr>)}</tbody></table>
 </div></div>;
}
