'use client';

import type { FormEvent } from 'react';
import styles from './studio.module.css';

export default function ContactForm({ email, studioName }: { email: string; studioName: string }) {
  function openEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const subject = encodeURIComponent(`Question for ${studioName}`);
    const body = encodeURIComponent(`${fields.get('message')}\n\n${fields.get('name')}\n${fields.get('email')}`);
    const recipient = encodeURIComponent(email).replace('%40', '@');
    window.location.href = `mailto:${recipient}?subject=${subject}&body=${body}`;
  }

  return <form className={styles.contactForm} onSubmit={openEmail}>
    <label>Name<input name="name" autoComplete="name" required maxLength={120}/></label>
    <label>Email<input type="email" name="email" autoComplete="email" required maxLength={254}/></label>
    <label>Message<textarea name="message" required maxLength={1000} rows={4}/></label>
    <button type="submit" className={styles.action}>Open email app</button>
  </form>;
}
