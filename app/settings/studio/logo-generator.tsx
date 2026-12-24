'use client';
import {useState,type CSSProperties} from 'react';
import {useSession} from '@/components/session-gate';
import {usePlanFeatures} from '@/components/plan-features';
export default function LogoGenerator({save,disabled}:{save:(file:File)=>Promise<boolean|undefined>;disabled:boolean}){
 const user=useSession(),features=usePlanFeatures();
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[preview,setPreview]=useState(''),[error,setError]=useState('');
 const [businessName,setName]=useState(''),[style,setStyle]=useState('Minimal'),[colors,setColors]=useState(''),[details,setDetails]=useState('');
 if(user?.role!=='OWNER'||!features?.aiReplies)return null;
 async function generate(){
  if(busy)return;setBusy(true);setError('');
  try{const response=await fetch('/api/studio/logo/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({businessName,style,colors,details})});const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to generate logo.');setPreview(data.image);}
  catch(e){setError(e instanceof Error?e.message:'Unable to generate logo.');}finally{setBusy(false);}
 }
 async function useLogo(){
  setBusy(true);setError('');
  try{const blob=await (await fetch(preview)).blob();if(await save(new File([blob],'studio-logo.webp',{type:'image/webp'}))){setPreview('');setOpen(false);}}
  finally{setBusy(false);}
 }
 return <div style={{display:'contents'}}>
  {!open?<button style={button} type="button" disabled={disabled} onClick={()=>setOpen(true)}>Generate logo with AI</button>:<div style={{border:'1px solid #8886',borderRadius:12,padding:16,display:'grid',gap:12,width:'100%',flexBasis:'100%',boxSizing:'border-box'}}>
   <h3 style={{margin:0}}>Create your business logo</h3>
   <p style={{margin:0}}>Preview before saving. Your current logo stays unchanged until you choose Use this logo. Up to three previews per 24 hours.</p>
   <label>Business name<input value={businessName} maxLength={100} disabled={busy} onChange={e=>setName(e.target.value)} style={field}/></label>
   <label>Style<select value={style} disabled={busy} onChange={e=>setStyle(e.target.value)} style={field}>{['Minimal','Elegant','Bold','Illustrated'].map(s=><option key={s}>{s}</option>)}</select></label>
   <label>Colors (optional)<input value={colors} maxLength={100} disabled={busy} onChange={e=>setColors(e.target.value)} style={field}/></label>
   <label>Design ideas (optional)<textarea value={details} maxLength={400} disabled={busy} onChange={e=>setDetails(e.target.value)} style={field}/></label>
   <div style={{display:'flex',gap:12,flexWrap:'wrap'}}><button style={button} type="button" disabled={busy||disabled||!businessName.trim()} onClick={()=>void generate()}>{busy?'Working…':preview?'Generate another preview':'Generate preview'}</button><button style={button} type="button" disabled={busy} onClick={()=>{setOpen(false);setPreview('');setError('');}}>Cancel</button></div>
   {busy&&<p role="status">Preparing your logo. This may take up to two minutes.</p>}
   {error&&<p role="alert">{error}</p>}
   {preview&&<><div style={{background:'#eee',borderRadius:8,padding:16}}><img src={preview} alt="Generated business logo preview — not saved" style={{display:'block',width:'100%',maxHeight:320,objectFit:'contain'}}/></div><p>Review the name and design before saving.</p><button style={button} type="button" disabled={busy||disabled} onClick={()=>void useLogo()}>Use this logo</button></>}
  </div>}
 </div>;
}

const field:CSSProperties={display:'block',width:'100%',boxSizing:'border-box',marginTop:6,minHeight:44,padding:'10px 12px',border:'1px solid #8888',borderRadius:8,background:'transparent',color:'inherit',font:'inherit'};
const button:CSSProperties={minHeight:44,padding:'10px 16px',border:'1px solid #8c77b5',borderRadius:10,background:'transparent',color:'inherit',font:'inherit',fontWeight:600,cursor:'pointer'};
