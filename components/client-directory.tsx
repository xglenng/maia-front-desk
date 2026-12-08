'use client';
import {useMemo,useState} from 'react';
import {useSession} from '@/components/session-gate';
type Client={id:string;name:string;email:string|null;phone:string|null;createdAt:string};
function displayPhone(value:string){const match=/^\+1(\d{3})(\d{3})(\d{4})$/.exec(value);return match?`+1 (${match[1]}) ${match[2]}-${match[3]}`:value;}
export default function ClientDirectory({clients}:{clients:Client[]}){
 const user=useSession(),[search,setSearch]=useState('');
 const groups=useMemo(()=>{
  const result=new Map<string,Client[]>(),query=search.trim().toLocaleLowerCase();
  for(const client of [...clients].filter(c=>[c.name,c.phone,c.email].some(v=>v?.toLocaleLowerCase().includes(query))).sort((a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:'base'}))){
   const initial=client.name.trim().charAt(0).toLocaleUpperCase(),letter=/\p{L}/u.test(initial)?initial:'#';
   result.set(letter,[...(result.get(letter)||[]),client]);
  }
  return [...result];
 },[clients,search]);
 return <div className="content client-directory-content"><section className="client-directory" aria-label="Client directory">
 <div className="client-directory-heading"><h1>Clients</h1>{user?.role==='OWNER'&&<a className="client-directory-add" data-keep-colors href="/clients/new" aria-label="Add client"><span aria-hidden="true">+</span></a>}</div>
 <label className="client-directory-search"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input aria-label="Search clients" placeholder="Search clients by name, phone, email…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 {groups.length?groups.map(([letter,items])=><section className="client-directory-group" key={letter} aria-label={`Clients starting with ${letter}`}><h2>{letter}</h2><ul>{items.map(c=><li key={c.id}><a className="client-directory-row" href={`/clients/${c.id}/edit`} aria-label={`Edit ${c.name}`}><span className="client-directory-avatar" aria-hidden="true">{c.name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toLocaleUpperCase()}</span><span className="client-directory-details"><strong>{c.name}</strong><span className="client-directory-contact">{c.phone&&<span>{displayPhone(c.phone)}</span>}{c.phone&&c.email&&<span aria-hidden="true"> · </span>}{c.email&&<span>{c.email}</span>}{!c.phone&&!c.email&&<span>No contact details</span>}</span></span></a></li>)}</ul></section>):<p className="client-directory-empty">{search.trim()?'No clients match your search.':'No clients yet.'}</p>}
 </section></div>;
}
