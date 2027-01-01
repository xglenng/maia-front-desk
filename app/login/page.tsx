'use client';

import { useState, FormEvent } from 'react';
import styles from './login.module.css';
import PasswordInput from '@/components/password-input';
import { setupReturnPath } from '@/packages/auth/setup-return';
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { passkeyError, passkeyRequest, requirePasskeySupport } from '@/packages/auth/passkeys.client';

export default function Login() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');

    try {
      const data = Object.fromEntries(new FormData(e.currentTarget));

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });

      if (res.ok) {
        window.location.assign(setupReturnPath(new URLSearchParams(window.location.search).get('next')));
        return;
      }

      const body = await res.json();
      setError(body.error || 'Unable to sign in');
    } catch {
      setError('Unable to connect. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function signInWithPasskey() {
    setBusy(true);
    setError('');
    try {
      requirePasskeySupport();
      const { options } = await passkeyRequest<{ options: PublicKeyCredentialRequestOptionsJSON }>({ action: 'authentication-options' });
      const credential = await startAuthentication({ optionsJSON: options });
      await passkeyRequest({ action: 'authentication-verify', credential });
      window.location.assign(setupReturnPath(new URLSearchParams(window.location.search).get('next')));
    } catch (reason) {
      setError(passkeyError(reason));
    } finally { setBusy(false); }
  }

  return (
    <main
      className={styles.page}
      style={{
        maxWidth: 420,
        margin: '70px auto',
        padding: 24
      }}
    >
      <h1>Sign in to Maia</h1>

      <p>Sign in to manage your studio.</p>

      <form
        onSubmit={submit}
        style={{
          display: 'grid',
          gap: 16
        }}
      >
        <label>
          Email
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            style={{
              display: 'block',
              width: '100%',
              padding: 10,
              boxSizing: 'border-box',
              minHeight: 48,
              marginTop: 6,
              border: '1px solid #cfd2d5',
              borderRadius: 10
            }}
          />
        </label>

        <PasswordInput label="Password" name="password" autoComplete="current-password" required />

        <a href="/forgot-password">Forgot password?</a>

        <button
          disabled={busy}
          className={styles.primary}
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>

        {error && <p className={styles.error} role="alert">{error}</p>}
      </form>

      <button type="button" disabled={busy} onClick={signInWithPasskey} className={styles.secondary}>
        Sign in with a passkey
      </button>

      <p style={{ marginTop: 24 }}>
        New to Maia? <a href="/signup">Create your studio</a>
      </p>
    </main>
  );
}