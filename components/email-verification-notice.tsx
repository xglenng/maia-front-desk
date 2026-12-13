'use client';
import {useEffect,useState} from 'react';
export default function EmailVerificationNotice({organizationId}:{organizationId:string}){
 const [needed,setNeeded]=useState(false);
 useEffect(()=>{const controller=new AbortController();fetch('/api/auth/email-verification',{cache:'no-store',signal:controller.signal}).then(async r=>{if(r.ok){const data=await r.json();setNeeded(data.required&&!data.verified);}}).catch(()=>{});return()=>controller.abort();},[organizationId]);
 if(!needed)return null;
 return <aside role="status" style={{padding:'10px 16px',border:'1px solid #b06353',borderRadius:12,margin:12,lineHeight:1.5}}>Verify your studio owner email to start a trial or activate messaging. <a href="/verify-email">Verify email</a></aside>;
}
