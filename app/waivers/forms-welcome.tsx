'use client';

import { useEffect, useState } from 'react';

export default function FormsWelcome({ ownerKey, onImport }: {
  ownerKey: string;
  onImport: () => void;
}) {
  const storageKey = 'maia:forms-intro:' + ownerKey;
  const [dismissedKey, setDismissedKey] = useState('');
  const [visibleKey, setVisibleKey] = useState('');

  useEffect(() => {
    if (!ownerKey) return;
    try {
      if (!localStorage.getItem(storageKey)) setVisibleKey(storageKey);
    } catch {
      setVisibleKey(storageKey);
    }
  }, [ownerKey, storageKey]);

  function dismiss() {
    setDismissedKey(storageKey);
    try { localStorage.setItem(storageKey, 'seen'); } catch {}
  }

  if (!ownerKey || visibleKey !== storageKey || dismissedKey === storageKey) return null;
  return <section className="forms-welcome" aria-labelledby="forms-welcome-title">
    <img src="/images/forms-workflow.webp" alt="" width={768} height={512}/>
    <div className="forms-welcome-copy">
      <h2 id="forms-welcome-title">Set up your studio forms</h2>
      <p>Bring over an existing form or build one in Maia. Preview what clients will see and choose when consent forms are sent.</p>
      <div className="forms-flow-actions">
        <button type="button" onClick={() => { dismiss(); onImport(); }}>Import forms</button>
        <a href="/waivers/new" onClick={dismiss}>Create new form</a>
      </div>
      <button type="button" className="forms-flow-text" onClick={dismiss}>Go to form library</button>
    </div>
  </section>;
}
