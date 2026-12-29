'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './guided-setup-prompt.module.css';

export function GuidedSetupPrompt({ ownerId, organizationId }: { ownerId: string; organizationId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [managedTexting, setManagedTexting] = useState(false);
  const dismissalKey = `maia:guided-setup-welcome:${organizationId}:${ownerId}`;
  const textingKey = `maia:texting-setup:${organizationId}`;

  function clearWelcomeQuery() {
    const url = new URL(window.location.href);
    if (url.searchParams.get('welcome') !== 'setup') return;
    url.searchParams.delete('welcome');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('welcome') !== 'setup') return;
    try {
      if (localStorage.getItem(dismissalKey) === 'seen') {
        clearWelcomeQuery();
        return;
      }
      setManagedTexting(localStorage.getItem(textingKey) === 'managed');
    } catch { /* The URL still allows a first-run prompt when storage is unavailable. */ }
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [dismissalKey, textingKey]);

  function dismiss() {
    try {
      localStorage.setItem(dismissalKey, 'seen');
      localStorage.removeItem(textingKey);
    } catch { /* Removing the welcome parameter also prevents a repeat on reload. */ }
    clearWelcomeQuery();
    if (dialog.current?.open) dialog.current.close();
  }

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="guided-setup-title" aria-describedby="guided-setup-description" onCancel={event => {
      event.preventDefault();
      dismiss();
    }}>
      <h2 id="guided-setup-title">Want help setting up Maia?</h2>
      <p id="guided-setup-description">We’ll guide you through your website, services, hours, and booking settings. You can also start from the dashboard on your own.</p>
      {managedTexting && <p>You can <a href="/onboarding?step=messaging&amp;item=sms" onClick={dismiss}>review shared texting</a> whenever you’re ready.</p>}
      <div className={styles.actions}>
        <button type="button" autoFocus onClick={dismiss}>Not now</button>
        <a href="/onboarding" onClick={dismiss}>Start guided setup</a>
      </div>
    </dialog>
  );
}
