'use client';
import {useState} from 'react';
import {useSession} from './session-gate';
import {useThemePreference,type ThemePreference} from './theme';
import ReplyModal from './reply-modal';

export default function PlatformNavigation(){
 const user=useSession();
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [theme,chooseTheme,remember,chooseRemember]=useThemePreference();
 async function signOut(){
  if(busy)return;setBusy(true);setError('');
  try{const response=await fetch('/api/auth/session',{method:'DELETE'});if(!response.ok)throw Error();window.location.assign('/login');}
  catch{setError('Unable to sign out. Please try again.');setBusy(false);}
 }
 return <><nav className="platform-navigation" aria-label="Platform navigation">
 <a href="/platform">Platform dashboard</a>
 {user?.organization_id&&<a href="/">Studio dashboard</a>}
 {user?.role==='PLATFORM_ADMIN'?<button type="button" onClick={()=>setOpen(true)}>Account settings</button>:<a href="/settings">Settings</a>}
 <button type="button" disabled={busy} onClick={()=>void signOut()}>{busy?'Signing out…':'Sign out'}</button>
 </nav>{error&&!open&&<p role="alert">{error}</p>}
 {open&&<ReplyModal className="platform-account-settings" title="Platform account settings" busy={busy} error={error} onClose={()=>setOpen(false)}>
 <p><strong>{user?.name}</strong><br/>{user?.email}</p>
 <p>This account manages Maia’s platform dashboard. To open a studio dashboard, sign out and sign in with that studio’s account.</p>
 <label>Appearance<select value={theme} onChange={event=>chooseTheme(event.target.value as ThemePreference)}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
 <label><input type="checkbox" checked={remember} onChange={event=>chooseRemember(event.target.checked)}/> Remember appearance on this device</label>
 <button type="button" disabled={busy} onClick={()=>void signOut()}>{busy?'Signing out…':'Sign out'}</button>
 </ReplyModal>}</>;
}
