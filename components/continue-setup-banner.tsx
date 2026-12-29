'use client';

import { useEffect, useState } from 'react';
import type { OnboardingStep } from '@/packages/onboarding/readiness';
import {useSession} from './session-gate';
import {readSetupPosition,recommendedSetupPosition,resumeSetupHref} from '@/packages/onboarding/position';

type ReadinessData = {
  steps: OnboardingStep[];
};

type ContinueSetupBannerProps = {
  onNavigateToSetup?: () => void;
};

export function ContinueSetupBanner({ onNavigateToSetup }: ContinueSetupBannerProps) {
  const user=useSession();
  const [readiness, setReadiness] = useState<ReadinessData | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [savedPosition,setSavedPosition]=useState<ReturnType<typeof readSetupPosition>>(null);
  useEffect(()=>{if(user)setSavedPosition(readSetupPosition(user));},[user?.id,user?.organization_id]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');

    fetch('/api/onboarding/readiness', { cache: 'no-store' })
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Unable to load setup progress.');
        if (current) setReadiness(body.readiness as ReadinessData);
      })
      .catch(reason => {
        if (current) setError(reason instanceof Error ? reason.message : 'Unable to load setup progress.');
      })
      .finally(() => {
        if (current) setLoading(false);
      });

    return () => {
      current = false;
    };
  }, []);

  if (loading || error || !readiness || dismissed) return null;

  const next = recommendedSetupPosition(savedPosition, readiness.steps);
  if (!next) return null;
  const href = resumeSetupHref({ stage: next.stage, item: next.id }, next.stage);

  return (
    <div
      style={{
        background: 'linear-gradient(135deg, #181716 0%, #2d2b28 100%)',
        color: '#fff',
        padding: '14px 20px',
        borderRadius: 8,
        marginBottom: 20,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        fontSize: 13,
      }}
    >
      <span style={{ fontSize: 18 }}>✦</span>
      <div style={{ flex: 1 }}>
        <strong style={{ display: 'block', marginBottom: 2 }}>Continue setup</strong>
        <span style={{ color: '#ccc' }}>Recommended next · {next.title}</span>
      </div>
      <a
        href={href}
        onClick={onNavigateToSetup}
        style={{
          background: '#fff',
          color: '#181716',
          borderRadius: 6,
          padding: '8px 14px',
          fontSize: 12,
          fontWeight: 600,
          textDecoration: 'none',
          whiteSpace: 'nowrap',
        }}
      >
        Continue setup
      </a>
      <button
        onClick={() => setDismissed(true)}
        style={{
          background: 'transparent',
          border: 'none',
          color: '#ccc',
          cursor: 'pointer',
          fontSize: 16,
          padding: '0 4px',
          display: 'flex',
          alignItems: 'center',
        }}
        aria-label="Dismiss setup banner"
      >
        ×
      </button>
    </div>
  );
}
