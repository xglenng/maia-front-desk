'use client';

import Link from 'next/link';
import { useSession } from '@/components/session-gate';
import MessagingRegistration from '@/components/sms/toll-free-registration';
import '../../settings/sms/sms.css';
import styles from './texting.module.css';

export default function StudioWelcomeTextingPage() {
  const user = useSession();
  if (user?.role !== 'OWNER') return null;

  return <main className={styles.page}>
    <div className={styles.content}>
      <header className={styles.header}>
        <h1>Studio texting</h1>
        <Link href="/help">Help</Link>
      </header>
      <div className={styles.form}>
        <MessagingRegistration managed fromWelcome />
      </div>
      <nav className={styles.navigation} aria-label="Leave texting setup">
        <Link href="/studio-welcome">Back to setup</Link>
        <Link href="/">Go to dashboard</Link>
      </nav>
    </div>
  </main>;
}
