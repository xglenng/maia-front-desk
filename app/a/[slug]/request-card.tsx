'use client';

import { useEffect, useRef, useState } from 'react';
import { RequestForm } from '@/app/request/request-form';
import styles from './studio.module.css';

export default function RequestCard({ id, name, artist, token, openByDefault = false }: { id: string; name: string; artist: string; token: string; openByDefault?: boolean }) {
  const [opened, setOpened] = useState(false);
  const card = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function openLinkedForm() {
      if (window.location.hash !== `#${id}` || !card.current) return;
      card.current.open = true;
      setOpened(true);
    }
    if (openByDefault && !window.location.hash && card.current) {
      card.current.open = true;
      setOpened(true);
    } else openLinkedForm();
    window.addEventListener('hashchange', openLinkedForm);
    return () => window.removeEventListener('hashchange', openLinkedForm);
  }, [id, openByDefault]);
  return <details id={id} ref={card} className={styles.requestCard} onToggle={event => {
    if (event.currentTarget.open) setOpened(true);
    else if (window.location.hash === `#${id}`) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }}>
    <summary><span><strong>{name}</strong><span className={styles.artistName}>{artist}</span></span><span className={styles.openLabel}>Open form <span aria-hidden="true">+</span></span></summary>
    {opened && <RequestForm formToken={token} embedded/>}
  </details>;
}
