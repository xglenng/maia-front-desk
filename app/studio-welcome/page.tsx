'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { BRAND_ASSET_ROOT } from '@/app/brand-assets';
import { industryOptions, type Industry } from '@/packages/onboarding/industry';
import { signupSources } from '@/packages/onboarding/welcome';
import styles from './welcome.module.css';

const photos: Record<Industry, string> = {
  TATTOO: 'tattoo', PIERCING: 'piercing', HAIR: 'hair', BARBER: 'barber',
  MASSAGE: 'massage', NAILS: 'nails', ESTHETICS: 'esthetics', LASHES: 'lashes', OTHER: 'other',
};

export default function StudioWelcome() {
  const [industries, setIndustries] = useState<Industry[]>([]);
  const [source, setSource] = useState('');
  const [detail, setDetail] = useState('');
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const photo = photos[industries.at(-1) ?? 'OTHER'];

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/session', { cache: 'no-store', signal: controller.signal })
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(session => { if (!session.welcomePending) setStep(3); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1) {
      if (industries.length) setStep(2);
      return;
    }
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/onboarding/welcome', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ industries, source: source || null, sourceDetail: source === 'other' ? detail : undefined }),
      });
      if (!response.ok) throw Error('Maia couldn’t save your answers. Try again.');
      setStep(3);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Maia couldn’t save your answers. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <main className={styles.shell}>
    <header className={styles.header}>
      <Image src={`${BRAND_ASSET_ROOT}/icon-48.png`} width={36} height={36} alt="" />
      <strong>Maia Front Desk</strong>
      <span>Studio setup</span>
    </header>
    <div className={styles.layout}>
      <section className={styles.content}>
        <p className={styles.progress}>Step {step} of 3</p>
        {step < 3 ? <form onSubmit={advance}>
          {step === 1 ? <fieldset className={styles.fields}>
            <legend>What does your business do?</legend>
            <p>Choose all the specialties you offer.</p>
            <div className={styles.choices}>
              {industryOptions.map(option => <label key={option.value}>
                <input type="checkbox" checked={industries.includes(option.value)} onChange={event => {
                  const checked = event.target.checked;
                  setIndustries(current => checked ? [...current, option.value] : current.filter(value => value !== option.value));
                }} />
                {option.label}
              </label>)}
            </div>
          </fieldset> : <fieldset className={styles.fields}>
            <legend>How did you first hear about Maia?</legend>
            <label className={styles.source}>Where you found us <span>(optional)</span>
              <select value={source} onChange={event => setSource(event.target.value)}>
                <option value="">Select an option</option>
                {Object.entries(signupSources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {source === 'other' && <label className={styles.source}>Where did you hear about us?
              <input value={detail} maxLength={160} onChange={event => setDetail(event.target.value)} />
            </label>}
          </fieldset>}
          {error && <p role="alert">{error}</p>}
          <div className={styles.actions}>
            {step === 2 && <button type="button" disabled={busy} onClick={() => setStep(1)}>Back</button>}
            <button type="submit" disabled={busy || (step === 1 && !industries.length)}>
              {busy ? 'Saving…' : step === 1 ? 'Continue' : 'Save and continue'}
            </button>
          </div>
        </form> : <>
          <h1>Connect your front desk</h1>
          <p>Set up the channels and payments your business uses. You can come back to these anytime.</p>
          <ul className={styles.tasks}>
            <li><a href="/onboarding?step=messaging&item=sms"><strong>Get a toll-free number</strong><span>Confirm your business details and set up texting.</span></a></li>
            <li><a href="/channels"><strong>Connect Instagram or Facebook</strong><span>Bring client messages into Maia.</span></a></li>
            <li><a href="/settings/payments"><strong>Connect your payment processor</strong><span>Choose Stripe or Square for online payments.</span></a></li>
          </ul>
          <div className={styles.actions}><a href="/">Go to dashboard</a></div>
        </>}
      </section>
      <aside className={styles.photo} aria-hidden="true">
        <Image key={photo} src={`/onboarding/${photo}.webp`} fill sizes="(max-width: 760px) 90vw, 40vw" alt="" priority={photo === 'other'} />
      </aside>
    </div>
  </main>;
}
