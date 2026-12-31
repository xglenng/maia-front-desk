'use client';
import { FormEvent, useEffect, useState, useRef } from 'react';
const field = { display:'block',width:'100%',padding:10,boxSizing:'border-box' as const,marginTop:6 };
export default function JoinStudioPage() {
  const initialized = useRef(false);
  const [inviteToken,setInviteToken] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const raw = window.location.hash.slice(1);
    // Do not retain the secret in the address bar or browser history.
    window.history.replaceState(null,'','/join');
    if (!raw) {
      setError('Open the full invitation link from your studio owner.');
      return;
    }

    async function validateInvitation() {
      try {
        const response = await fetch('/api/auth/invitations/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: raw }),
        });
        if (!response.ok) throw new Error('Invitation check failed');
        const body = await response.json();
        if (body.valid === true) setInviteToken(raw);
        else setError('This invitation is no longer valid');
      } catch {
        setError('Unable to check this invitation. Please reopen the original link to try again.');
      }
    }

    void validateInvitation();
  }, []);
  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    const data = new FormData(event.currentTarget);
    if (data.get('password') !== data.get('confirmPassword')) {setError('Passwords do not match.');return;}
    setBusy(true);
    try {
      const response = await fetch('/api/auth/invitations', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({token:inviteToken,email:data.get('email'),password:data.get('password')}) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      window.location.assign('/');
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to join the studio.'); }
    finally { setBusy(false); }
  }
  if (!inviteToken) {
    return <main style={{ maxWidth:440,margin:'60px auto',padding:24 }}>
      <h1>Join your studio</h1>
      {error ? <p role="alert">{error}</p> : <p role="status">Checking invitation…</p>}
    </main>;
  }

  return <main style={{ maxWidth:440,margin:'60px auto',padding:24 }}><h1>Join your studio</h1><p>Use your own email address—the one that received this invitation—and choose your own password. Your login will join the studio that invited you.</p>
    <form onSubmit={accept} style={{ display:'grid',gap:16 }}>
      <label>Your email address<input name="email" type="email" maxLength={254} autoComplete="username" required style={field}/></label>
      <label>Password<input name="password" type="password" minLength={10} maxLength={128} autoComplete="new-password" required style={field}/></label>
      <label>Confirm password<input name="confirmPassword" type="password" minLength={10} maxLength={128} autoComplete="new-password" required style={field}/></label>
      <button disabled={busy || !inviteToken}>{busy ? 'Joining…' : 'Join studio'}</button>
    </form>{error && <p role="alert">{error}</p>}<p>Already signed in? <a href="/">Open Maia to sign out</a> before accepting this invitation. Keep the original link until you finish.</p>
  </main>;
}
